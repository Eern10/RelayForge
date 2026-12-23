import pg from 'pg';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const adminURL = new URL(process.env.RELAY_TEST_PG_URL || 'http://missing');
if (
  !['127.0.0.1', 'localhost'].includes(adminURL.hostname) ||
  !['postgres:', 'postgresql:'].includes(adminURL.protocol) ||
  adminURL.search
)
  throw Error('Set RELAY_TEST_PG_URL to a disposable local PostgreSQL server with CREATEDB');
const count = Number(process.env.RUNS || 200),
  concurrency = Number(process.env.CONCURRENCY || 12);
if (
  !Number.isInteger(count) ||
  count < 20 ||
  count > 2000 ||
  !Number.isInteger(concurrency) ||
  concurrency < 1 ||
  concurrency > 50
)
  throw Error('Use 20–2000 runs and 1–50 clients');
const dbname = 'relaytest_' + randomBytes(10).toString('hex');
const admin = new pg.Client({ connectionString: adminURL.href });
await admin.connect();
await admin.query('CREATE DATABASE ' + dbname);
adminURL.pathname = '/' + dbname;
const pgURL = adminURL.href;
const client = new pg.Client({ connectionString: pgURL });
const folder = mkdtempSync(join(tmpdir(), 'relay-'));
const children = [];
const workerKey = randomBytes(32).toString('hex');
const base = {
  PATH: process.env.PATH,
  HOME: folder,
  RELAY_WORKER_TOKEN: workerKey,
  RELAY_CA: join(folder, 'ca.crt'),
};
function start(file, env) {
  const child = spawn(process.execPath, ['src/' + file + '.mjs'], {
    env: { ...base, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  children.push(child);
  return child;
}
function cert(name) {
  const run = (...args) => execFileSync('openssl', args, { cwd: folder, stdio: 'ignore' });
  run(
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-subj',
    '/CN=' + name,
    '-keyout',
    name + '.key',
    '-out',
    name + '.csr',
  );
  run(
    'x509',
    '-req',
    '-in',
    name + '.csr',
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
    name + '.crt',
  );
  return { RELAY_KEY: join(folder, name + '.key'), RELAY_CERT: join(folder, name + '.crt') };
}
async function freePort() {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  s.close();
  return String(p);
}
async function coordinator(keys) {
  const port = await freePort();
  const child = start('server', {
    ...keys,
    PORT: '0',
    RELAY_WORKERS: '0',
    RELAY_TLS_PORT: port,
    RELAY_PG_URL: pgURL,
    RELAY_MAX_ACTIVE: String(count + 20),
  });
  const line = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Coordinator exited');
    }),
  ]);
  return { child, url: line[0].toString().trim().split(' ').at(-1), rpc: 'https://127.0.0.1:' + port };
}
async function call(c, path, body, key) {
  const res = await fetch(c.url + path, {
    signal: AbortSignal.timeout(12000),
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await res.json();
  if (!res.ok) throw Error(path + ' ' + res.status + ' ' + result.error);
  return result;
}
async function until(fn, ms = 15000) {
  const deadline = Date.now() + ms;
  do {
    const result = await fn();
    if (result) return result;
    await wait(50);
  } while (Date.now() < deadline);
  throw Error('Timed out: ' + fn.toString().slice(0, 150));
}
try {
  await client.connect();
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
      '-keyout',
      'ca.key',
      '-out',
      'ca.crt',
      '-subj',
      '/CN=RelayTest',
    ],
    { cwd: folder, stdio: 'ignore' },
  );
  writeFileSync(join(folder, 'ext'), 'subjectAltName=IP:127.0.0.1\n');
  const keys = cert('server'),
    workerKeys = cert('worker');
  const a = await coordinator(keys),
    b = await coordinator(keys);
  const leader = (await call(a, '/api/health')).leader ? a : b;
  const standby = leader === a ? b : a;
  const term = (await call(leader, '/api/health')).epoch;
  const endpoints = [leader.rpc, standby.rpc].join(',');
  for (let i = 0; i < 4; i++) start('worker', { ...workerKeys, RELAY_COORDINATOR: endpoints });
  await until(async () => (await call(standby, '/api/health')).workers === 4);
  const graph = {
    nodes: ['trigger', 'transform', 'summary', 'merge'].map((type, i) => ({
      id: 'n' + i,
      type,
      x: i * 160,
      y: 30,
      label: 'Relay test',
    })),
    edges: [0, 1, 2].map((i) => ({ id: 'e' + i, from: 'n' + i, to: 'n' + (i + 1), when: 'always' })),
  };
  await call(a, '/api/dag/graph', { graph, base: 1 });
  await call(b, '/api/dag/publish', { base: 2, enabled: true });
  const durations = [],
    ids = new Set(),
    input = { priority: 'standard', timeout: false };
  const startTime = performance.now();
  async function submit(offset, limit, targets) {
    let index = offset;
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (index < limit) {
          const i = index++,
            t = performance.now();
          const result = await call(targets[i % targets.length], '/hooks/admissions', input, 'load-' + i);
          assert.equal(result.duplicate, false);
          ids.add(result.id);
          durations.push(performance.now() - t);
        }
      }),
    );
  }
  const cut = Math.floor(count / 2);
  await submit(0, cut, [a, b]);
  await until(
    async () =>
      Number(
        (await client.query("SELECT count(*) FROM dag_runs WHERE state::jsonb->>'status'='waiting_worker'"))
          .rows[0].count,
      ) > 0,
  );
  const crash = performance.now();
  leader.child.kill('SIGKILL');
  const submits = submit(cut, count, [standby]);
  const after = await until(async () => {
    const s = await call(standby, '/api/health');
    return s.leader && s.epoch > term && s;
  });
  const recovery = performance.now() - crash;
  await submits;
  const replay = await call(standby, '/hooks/admissions', input, 'load-0');
  assert.ok(replay.duplicate && ids.has(replay.id));
  const replacement = await coordinator(keys);
  assert.equal((await call(replacement, '/api/health')).leader, false);
  await until(async () => !(await call(standby, '/api/health')).active, 180000);
  const elapsed = performance.now() - startTime;
  const rows = (await client.query('SELECT state FROM dag_runs')).rows.map((x) => JSON.parse(x.state));
  assert.equal(rows.length, count);
  assert.equal(ids.size, count);
  const used = new Set();
  for (const r of rows) {
    assert.equal(r.status, 'succeeded');
    assert.equal(r.steps.n3.output.values.length, 2);
    assert.equal(JSON.parse(r.steps.n2.output.values[1]).words, 2);
    assert.equal(r.events.filter((e) => e.node === 'n2' && e.kind === 'succeeded').length, 1);
    used.add(r.events.find((e) => e.kind === 'claimed').message);
  }
  assert.ok(used.size >= 2);
  durations.sort((x, y) => x - y);
  // Freeze the second leader, let its lease expire and then resume the stale process.
  standby.child.kill('SIGSTOP');
  const takeover = await until(async () => {
    const s = await call(replacement, '/api/health');
    return s.leader && s.epoch > after.epoch && s;
  });
  standby.child.kill('SIGCONT');
  await wait(550);
  const resumed = await call(standby, '/api/health');
  assert.equal(resumed.leader, false);
  assert.equal(resumed.epoch, takeover.epoch);
  // A missed schedule interval must produce a single catch-up run.
  await call(replacement, '/api/dag/schedule', { base: 2, minutes: 60, priority: 'standard', enabled: true });
  await client.query(
    "UPDATE prefs SET value=jsonb_set(value::jsonb,'{next}','0')::text WHERE key='schedule'",
  );
  await until(
    async () =>
      Number(
        (
          await client.query(
            "SELECT count(*) FROM dag_runs WHERE state::jsonb->>'source'='schedule' AND state::jsonb->>'status'='succeeded'",
          )
        ).rows[0].count,
      ) > 0,
  );
  const scheduled = await client.query("SELECT id FROM dag_runs WHERE state::jsonb->>'source'='schedule'");
  assert.equal(scheduled.rowCount, 1);
  const latency = (p) => Math.round(durations[Math.ceil(count * p) - 1]);
  console.log(
    JSON.stringify(
      {
        runs: count,
        concurrency,
        workerProcesses: used.size,
        coordinators: 2,
        initialEpoch: term,
        recoveredEpoch: after.epoch,
        failoverMs: Math.round(recovery),
        submissionP50Ms: latency(0.5),
        submissionP95Ms: latency(0.95),
        submissionP99Ms: latency(0.99),
        totalMs: Math.round(elapsed),
        runsPerSecond: Number(((count * 1000) / elapsed).toFixed(2)),
        resumedLeaderFenced: true,
        catchupRuns: scheduled.rowCount,
        failed: 0,
        duplicateCompletions: 0,
        replayDeduplicated: true,
      },
      null,
      2,
    ),
  );
} finally {
  for (const child of children) if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
  await client.end();
  await admin.query('DROP DATABASE ' + dbname + ' WITH (FORCE)');
  await admin.end();
  rmSync(folder, { recursive: true, force: true });
}
