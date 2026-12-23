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
