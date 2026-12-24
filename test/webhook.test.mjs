import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('publish, edit draft, restart and redeliver without duplicating a run', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-'));
  let server, url;
  async function start() {
    server = spawn(process.execPath, ['src/server.mjs'], {
      env: { HOME: dir, PATH: process.env.PATH, PORT:'0',RELAY_FIXTURE:'1', RELAY_DB: join(dir, 'test.sqlite') },
    });
    const [line] = await once(server.stdout, 'data');
    url = line.toString().trim().split(' ').at(-1);
  }
  async function stop() {
    if (server?.exitCode === null) {
      server.kill();
      await once(server, 'exit');
    }
  }
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  await start();
  async function request(path, data, status = 200, headers = {}) {
    const res = await fetch(
      url + path,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify(data),
          },
    );
    const result = await res.json();
    assert.equal(res.status, status, result.error);
    return result;
  }
  const hook = (status, priority = 'urgent') =>
    request('/hooks/admissions', { priority }, status, { 'Idempotency-Key': 'one' });
  await hook(400);
  const { graph } = await request('/api/dag');
  await request('/api/dag/publish', { base: 1, enabled: true });
  graph.nodes[0].label = 'New draft';
  await request('/api/dag/graph', { graph, base: 1 });
  await request('/api/dag/graph', { graph, base: 1 }, 400);
  assert.equal((await request('/api/dag/versions/1')).graph.nodes[0].label, undefined);
  const first = await hook(201);
  assert.equal(first.version, 1);
  await stop();
  await start();
  assert.equal((await hook(200)).id, first.id);
  await hook(400, 'standard');
  const state = await request('/api/dag');
  assert.equal(state.runs.length, 1);
  assert.equal(state.version, 2);
  assert.equal(state.runs[0].graph.nodes[0].label, undefined);
  await request('/api/dag/publish', { base: 2, enabled: false });
  await hook(400);
});

test('SQLite contention keeps liveness responsive and overload retries preserve one admission', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-busy-'));
  const path = join(dir, 'test.sqlite');
  const token = randomUUID();
  const child = spawn(process.execPath, ['src/server.mjs'], {
    env: { HOME: dir, PATH: process.env.PATH, PORT: '0', RELAY_ISOLATED_TEST: '1',
      RELAY_DB: path, RELAY_WORKERS: '0', RELAY_MAX_ACTIVE: '1', RELAY_METRICS_TOKEN: token },
  });
  let lock;
  t.after(async () => {
    lock?.close();
    if (child.exitCode === null && !child.signalCode) {
      child.kill();
      await once(child, 'exit');
    }
    rmSync(dir, {recursive:true, force:true});
  });
  const [line] = await once(child.stdout, 'data', {signal: AbortSignal.timeout(10000)});
  const url = String(line).trim().split(' ').at(-1);
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const submit = key => fetch(url + '/api/dag/run', {
    method: 'POST', headers: {'Content-Type':'application/json', 'Idempotency-Key':key},
    body: JSON.stringify({priority:'urgent',timeout:false}), signal: AbortSignal.timeout(8000),
  });
  lock = new DatabaseSync(path);
  lock.exec('BEGIN IMMEDIATE');
  const key = randomUUID();
  const blocked = submit(key);
  await new Promise(resolve => setTimeout(resolve, 100));
  // The lock stays held until the write gives up. Liveness must still make progress.
  const live = await fetch(url + '/livez', {signal: AbortSignal.timeout(1500)});
  assert.equal(live.status, 200);
  const unavailable = await blocked;
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('retry-after'), '1');
  lock.exec('ROLLBACK');
  const first = await submit(key);
  assert.equal(first.status, 201);
  const full = await submit(randomUUID());
  assert.equal(full.status, 429);
  assert.equal(full.headers.get('retry-after'), '1');
  const replay = await submit(key);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).id, (await first.json()).id);
  assert.equal(lock.prepare('SELECT count(*) n FROM dag_runs').get().n, 1);
  const metrics = await (await fetch(url + '/metrics', {headers:{Authorization:'Bearer '+token}})).text();
  assert.match(metrics, /^relayforge_capacity_rejections_total 1$/m);
  assert.match(metrics, /^relayforge_sqlite_busy_retries_total [1-9]\d*$/m);
  assert.match(metrics, /^relayforge_sqlite_busy_timeouts_total [1-9]\d*$/m);
});
