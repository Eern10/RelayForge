import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { canary } from '../src/monitor.mjs';
import { accessPolicy } from '../src/access.mjs';

test('canary workflow cannot read a provider or perform live writes', () => {
  const run = canary(42);
  assert.equal(run.created, 42);
  assert.deepEqual(
    run.graph.nodes.map((n) => n.type),
    ['trigger', 'transform', 'summary', 'merge'],
  );
  assert.equal(run.source, 'canary');
});
test('monitor and canary access require distinct tokens even in local mode', () => {
  const check = accessPolicy({});
  assert.equal(check('/metrics'), false);
  assert.equal(check('/api/canary'), false);
  assert.throws(() =>
    accessPolicy({ RELAY_CANARY_TOKEN: 'a'.repeat(32), RELAY_METRICS_TOKEN: 'a'.repeat(32) }),
  );
});
test('production profile reports real worker results and deduplicates checks', async (t) => {
  const secret = () => randomBytes(32).toString('hex');
  const admin = secret(),
    metrics = secret(),
    probe = secret();
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    RELAY_DB: ':memory:',
    PORT: '0',
    NODE_ENV: 'production',
    RELAY_WORKER_TOKEN: secret(),
    RELAY_ADMIN_PASSWORD: admin,
    RELAY_WEBHOOK_TOKEN: secret(),
    RELAY_CANARY_TOKEN: probe,
    RELAY_METRICS_TOKEN: metrics,
  };
  const child = spawn(process.execPath, ['src/server.mjs'], { env });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
  });
  const [line] = await once(child.stdout, 'data');
  const base = line.toString().trim().split(' ').at(-1);
  const get = (path, token) => fetch(base + path, { headers: { Authorization: 'Bearer ' + token } });
  assert.equal((await get('/metrics', probe)).status, 401);
  assert.equal((await get('/api/monitor', metrics)).status, 401);
  const key = randomUUID();
  const post = (token) =>
    fetch(base + '/api/canary', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': key },
    });
  assert.equal((await post(metrics)).status, 401);
  const first = await (await post(probe)).json(),
    replay = await (await post(probe)).json();
  assert.equal(first.id, replay.id);
  assert.equal(replay.duplicate, true);
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/canary.mjs'], {
    env: {
      RELAY_CANARY_ORIGIN: base,
      RELAY_CANARY_TOKEN: probe,
      RELAY_CANARY_COUNT: '2',
      RELAY_CANARY_INTERVAL_MS: '1000',
    },
  });
  assert.match(stdout, /"completed":2/);
  const stats = await (await get('/metrics', metrics)).text();
  assert.match(stats, /relayforge_runs_30m 3/);
  assert.equal(stats.includes(first.id), false);
  const snapshot = await (
    await fetch(base + '/api/monitor', {
      headers: { Authorization: 'Basic ' + Buffer.from('operator:' + admin).toString('base64') },
    })
  ).json();
  assert.equal(snapshot.buckets.length, 30);
  assert.equal(snapshot.workers.length, 2);
  assert.equal(
    snapshot.buckets.reduce((n, b) => n + b.succeeded, 0),
    3,
  );
});
