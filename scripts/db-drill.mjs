// Disposable local pair. Only the exit of the exact postmaster this process owns permits promotion.
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, writeFileSync, cpSync, rmSync, appendFileSync, chmodSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import pg from 'pg';
import { database } from '../src/database.mjs';
process.umask(0o077);
const pgBin =
  process.env.PG_BIN || (existsSync('.tools/postgres/bin/postgres') ? '.tools/postgres/bin' : null);
const bin = (name) => (pgBin ? join(resolve(pgBin), name) : name);
const root = mkdtempSync(join(tmpdir(), 'rfpg-'));
const secret = () => randomBytes(32).toString('hex');
const password = secret(),
  probe = secret(),
  admin = secret(),
  metrics = secret();
const primary = join(root, 'a'),
  standby = join(root, 'b');
const loop = '127.0.0.1';
const env = { PATH: process.env.PATH, HOME: root, LC_ALL: 'C' };
const children = [];
async function serverPort() {
  const s = createServer().listen(0, loop);
  await once(s, 'listening');
  const p = s.address().port;
  s.close();
  return p;
}
async function until(fn, limit = 30000) {
  const start = Date.now();
  let lastFailure;
  while (Date.now() - start < limit) {
    try {
      const result = await fn();
      if (result) return result;
    } catch (e) {
      lastFailure = e.code || e.message;
    }
    await wait(100);
  }
  throw Error('Drill condition timed out: ' + fn.toString().slice(0, 100) + ' ' + (lastFailure || ''));
}
function start(path, args, config = env) {
  const child = spawn(path, args, { env: config, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  child.stderr.on('data', () => {});
  return child;
}
async function query(port, sql) {
  const c = new pg.Client({
    host: loop,
    port,
    user: 'relay',
    password,
    database: 'postgres',
    connectionTimeoutMillis: 1500,
    query_timeout: 3500,
  });
  c.on('error', () => {});
  try {
    await c.connect();
    return (await c.query(sql)).rows;
  } finally {
    await c.end();
  }
}
let writer;
const sockets = new Set();
const proxy = createServer((socket) => {
  if (!writer) {
    socket.destroy();
    return;
  }
  const upstream = connect(writer, loop);
  sockets.add(socket);
  socket.on('close', () => {
    sockets.delete(socket);
    upstream.destroy();
  });
  socket.on('error', () => upstream.destroy());
  upstream.on('error', () => socket.destroy());
  upstream.on('close', () => socket.destroy());
  socket.pipe(upstream).pipe(socket);
});
try {
  const portA = await serverPort(),
    portB = await serverPort();
  writeFileSync(join(root, 'pw'), password + '\n');
  execFileSync(
    bin('initdb'),
    [
      '-D',
      primary,
      '-U',
      'relay',
      '--pwfile=' + join(root, 'pw'),
      '-A',
      'scram-sha-256',
      '--locale=C',
      '-E',
      'UTF8',
    ],
    { env, stdio: 'pipe' },
  );
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=RelayDrill',
      '-keyout',
      'ca.key',
      '-out',
      'ca.crt',
    ],
    { cwd: root, stdio: 'ignore' },
  );
  execFileSync(
    'openssl',
    [
      'req',
      '-new',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-subj',
      '/CN=localhost',
      '-keyout',
      'pg.key',
      '-out',
      'pg.csr',
    ],
    { cwd: root, stdio: 'ignore' },
  );
  writeFileSync(join(root, 'ext'), 'subjectAltName=IP:127.0.0.1\n');
  execFileSync(
    'openssl',
    [
      'x509',
      '-req',
      '-in',
      'pg.csr',
      '-CA',
      'ca.crt',
      '-CAkey',
      'ca.key',
      '-CAcreateserial',
      '-days',
      '1',
      '-extfile',
      'ext',
      '-out',
      'pg.crt',
    ],
    { cwd: root, stdio: 'ignore' },
  );
  chmodSync(join(root, 'pg.key'), 0o600);
  appendFileSync(
    join(primary, 'postgresql.conf'),
    `
listen_addresses='127.0.0.1'
unix_socket_directories=''
shared_buffers='16MB'
wal_keep_size='64MB'
ssl=on
ssl_cert_file='${root}/pg.crt'
ssl_key_file='${root}/pg.key'
`,
  );
  cpSync(primary, standby, { recursive: true });
  writeFileSync(join(standby, 'standby.signal'), '');
  appendFileSync(
    join(standby, 'postgresql.conf'),
    `primary_conninfo='host=127.0.0.1 port=${portA} user=relay password=${password} application_name=replica sslmode=require'\n`,
  );
  const a = start(bin('postgres'), ['-D', primary, '-p', String(portA)]);
  await until(() => query(portA, 'SELECT 1'));
  start(bin('postgres'), ['-D', standby, '-p', String(portB)]);
  await until(
    async () => (await query(portA, "SELECT 1 FROM pg_stat_replication WHERE state='streaming'")).length,
  );
  await query(portA, "ALTER SYSTEM SET synchronous_standby_names='FIRST 1 (replica)'");
  await query(portA, 'SELECT pg_reload_conf()');
  await until(
    async () => (await query(portA, "SELECT 1 FROM pg_stat_replication WHERE sync_state='sync'")).length,
  );
  writer = portA;
  proxy.listen(0, loop);
  await once(proxy, 'listening');
  const url = 'postgresql://relay:' + password + '@127.0.0.1:' + proxy.address().port + '/postgres';
  // Exercise an active, checked-out connection lost between SQL statements.
  const check = await database({ RELAY_PG_URL: url, RELAY_PG_CA: join(root, 'ca.crt') });
  await assert.rejects(
    check.tx(async () => {
      const { pid } = await check.db.prepare('SELECT pg_backend_pid() AS pid').get();
      assert.ok(Number.isSafeInteger(pid));
      await query(portA, 'SELECT pg_terminate_backend(' + pid + ')');
      await wait(150);
      await check.db.prepare('SELECT 1').get();
    }),
  );
  assert.equal(await check.tx(() => check.writable()), true);
  await check.db.close();
  const app = start(process.execPath, ['src/server.mjs'], {
    ...env,
    PORT: '0',
    RELAY_WORKERS: '2',
    RELAY_PG_URL: url,
    RELAY_PG_CA: join(root, 'ca.crt'),
    NODE_ENV: 'production',
    RELAY_ADMIN_PASSWORD: admin,
    RELAY_WEBHOOK_TOKEN: secret(),
    RELAY_WORKER_TOKEN: secret(),
    RELAY_CANARY_TOKEN: probe,
    RELAY_METRICS_TOKEN: metrics,
  });
  const line = await Promise.race([
    once(app.stdout, 'data'),
    once(app, 'exit').then(() => {
      throw Error('Server startup failed');
    }),
  ]);
  const base = line[0].toString().trim().split(' ').at(-1);
  const request = async (path, key) => {
    if (app.exitCode !== null) throw Error('Coordinator stopped with exit ' + app.exitCode);
    const response = await fetch(base + path, {
      method: key ? 'POST' : 'GET',
      headers: {
        Authorization: path.startsWith('/api/canary')
          ? 'Bearer ' + probe
          : 'Basic ' + Buffer.from('operator:' + admin).toString('base64'),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
    return response.json();
  };
  const initial = await until(async () => {
    const m = await request('/api/monitor');
    return m.workers.length === 2 && m.database.streaming === 1 && m;
  });
  const results = [];
  const run = async (i) => {
    const key = 'relay-drill-' + String(i).padStart(4, '0');
    const { id } = await until(() => request('/api/canary', key));
    results.push({ id, key });
    return id;
  };
  for (let i = 0; i < 12; i++) await run(i);
  const started = performance.now();
  const watcher = (async () => {
    await once(a, 'exit');
    writer = null;
    for (const s of sockets) s.destroy();
    execFileSync(bin('pg_ctl'), ['-D', standby, '-w', '-t', '20', 'promote'], { env, stdio: 'pipe' });
    await until(async () => !(await query(portB, 'SELECT pg_is_in_recovery() AS standby'))[0].standby);
    writer = portB;
  })();
  a.kill('SIGQUIT');
  await watcher;
  const promotionMs = Math.round(performance.now() - started);
  await run(12);
  const resumedMs = Math.round(performance.now() - started);
  for (let i = 13; i < 40; i++) await run(i);
  const replay = await request('/api/canary', results[0].key);
  assert.equal(replay.id, results[0].id);
  assert.equal(replay.duplicate, true);
  await until(
    async () =>
      Number(
        (
          await query(
            portB,
            "SELECT count(*) AS total FROM dag_runs WHERE state::jsonb->>'status'='succeeded'",
          )
        )[0].total,
      ) === 40,
    160000,
  );
  const rows = await query(portB, 'SELECT id,state FROM dag_runs');
  assert.equal(rows.length, 40);
  for (const { id } of results) assert.ok(rows.find((r) => r.id === id));
  const end = await until(async () => {
    const m = await request('/api/monitor');
    return m.database.streaming === 0 && m.active === 0 && m;
  });
  assert.equal(initial.instance, end.instance);
  console.log(
    JSON.stringify(
      {
        postgresql: 'synchronous streaming',
        checkedOutDisconnectRecovered: true,
        nodeEnv: 'production',
        promotionMs,
        resumedMs,
        acceptedBeforeCrash: 12,
        total: 40,
        succeeded: 40,
        missing: 0,
        replayDeduplicated: true,
        appRestarted: false,
      },
      null,
      2,
    ),
  );
} finally {
  writer = null;
  proxy.close();
  for (const s of sockets) s.destroy();
  for (const c of children.reverse())
    if (c.exitCode === null && !c.signalCode)
      c.kill(c.spawnfile.endsWith('/postgres') ? 'SIGINT' : 'SIGTERM');
  await wait(1500);
  for (const c of children) if (c.exitCode === null && !c.signalCode) c.kill('SIGKILL');
  rmSync(root, { recursive: true, force: true });
}
