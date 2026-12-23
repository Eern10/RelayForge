import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { configureSchedule, scheduler, queue } from '../src/queue.mjs';
import { WATCH_DAG, createDagRun, stepDag, previewNode } from '../public/dag.mjs';
import { perform } from '../src/tasks.mjs';

const input = { priority: 'standard', timeout: false };
test('schedule pins a revision and coalesces downtime', async () => {
  const versions = {
    check: (id) => assert.equal(id, 7),
    read: (id) => {
      assert.equal(id, 7);
      return { graph: WATCH_DAG };
    },
  };
  const settings = { priority: 'urgent', enabled: true, minutes: 1, base: 7 };
  await assert.rejects(configureSchedule({ ...settings, minutes: 0 }, versions));
  let schedule = await configureSchedule(settings, versions, 0);
  const runs = [];
  const store = {
    get: () => schedule,
    put: (k, v) => (schedule = v),
    versions,
    saveDag: (r) => runs.push(r),
  };
  for (const time of [59999, 180001, 180002]) await scheduler(store, time);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].version, 7);
  assert.equal(runs[0].source, 'schedule');
  assert.equal(schedule.next, 240000);
  schedule = await configureSchedule({ enabled: false }, versions);
  await scheduler(store, 240000);
  assert.equal(runs.length, 1);
});

test('leases fence stale workers and do not grant approval', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE dag_runs(id TEXT PRIMARY KEY,state TEXT,created INTEGER)');
  const saveDag = (r) =>
    db.prepare('REPLACE INTO dag_runs VALUES(?,?,?)').run(r.id, JSON.stringify(r), r.created);
  const findDag = (id) => JSON.parse(db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id).state);
  const q = await queue({ db, saveDag, findDag });
  const run = stepDag(stepDag(createDagRun(WATCH_DAG, input), 1), 2);
  saveDag(run);
  const worker = { worker: 'a', capabilities: ['github'] };
  const first = await q.claim(worker, 3);
  assert.equal(await q.claim({ ...worker, worker: 'b' }, 4), null);
  assert.equal(JSON.stringify(findDag(run.id)).includes(first.lease), false);
  await assert.rejects(q.renew({ ...first, worker: 'b' }, 40000));
  await q.renew({ ...first, worker: 'a' }, 40000);
  assert.equal(await q.claim({ ...worker, worker: 'b' }, 120004), null);
  const second = await q.claim({ ...worker, worker: 'b' }, 160001);
  await assert.rejects(q.complete({ ...first, value: 'old' }, 160002), /Stale/);
  await q.complete({ ...second, value: 'fresh', approved: true }, 160003);
  await assert.rejects(q.complete({ ...second, value: 'duplicate' }, 160004), /Stale/);
  assert.deepEqual(findDag(run.id).steps.repo.output, {
    priority: 'standard',
    approved: false,
    values: ['fresh'],
  });
  db.close();
});
test('preview cannot dispatch API requests or model calls', () => {
  assert.equal(previewNode(WATCH_DAG, input, 'review').trace.at(-1), 'repo · queued');
});
test('credentials only reach the fixed GitHub origin and response fields are filtered', async () => {
  const task = { type: 'github', target: 'example/repo', auth: true };
  const value = await perform(
    task,
    async (url, { headers, redirect }) => {
      assert.equal(url, 'https://api.github.com/repos/example/repo');
      assert.equal(redirect, 'error');
      assert.equal(headers.Authorization, 'Bearer fake');
      return Response.json({ stargazers_count: 10, forks_count: 2, open_issues_count: 3, secret: 'fake' });
    },
    async () => 'fake',
  );
  assert.equal(value.includes('fake'), false);
  await assert.rejects(perform({ ...task, target: '../bad' }), /owner/);
  await assert.rejects(
    perform(
      task,
      async () => {},
      async () => {
        throw Error('fake');
      },
    ),
    /Credential unavailable/,
  );
  const npm = await perform({ type: 'npm', target: '@org/pkg' }, async (url, { headers }) => {
    assert.equal(headers.Authorization, undefined);
    assert.ok(url.endsWith('%40org%2Fpkg/latest'));
    return Response.json({ version: '1.2.3' });
  });
  assert.equal(JSON.parse(npm).version, '1.2.3');
});

import { accessPolicy } from '../src/access.mjs';
test('production credentials are separate for editor, webhook and workers', () => {
  const env = {
    NODE_ENV: 'production',
    RELAY_ADMIN_PASSWORD: 'a'.repeat(32),
    RELAY_WEBHOOK_TOKEN: 'b'.repeat(32),
    RELAY_WORKER_TOKEN: 'c'.repeat(32),
  };
  assert.throws(() => accessPolicy({ NODE_ENV: 'production' }));
  assert.throws(() => accessPolicy({ ...env, RELAY_ADMIN_PASSWORD: env.RELAY_WEBHOOK_TOKEN }));
  const allow = accessPolicy(env);
  assert.equal(allow('/api/dag'), false);
  assert.equal(allow('/api/dag', 'Bearer ' + env.RELAY_WEBHOOK_TOKEN), false);
  assert.equal(
    allow('/api/dag', 'Basic ' + Buffer.from('operator:' + env.RELAY_ADMIN_PASSWORD).toString('base64')),
    true,
  );
  assert.equal(allow('/hooks/admissions', 'Bearer ' + env.RELAY_WORKER_TOKEN), false);
  assert.equal(allow('/hooks/admissions', 'Bearer ' + env.RELAY_WEBHOOK_TOKEN), true);
});

test('configured read retries stop on budget and expired final leases are reaped without a worker',async()=>{
  for(const expire of [false,true]){
    const db=new DatabaseSync(':memory:');
    db.exec('CREATE TABLE dag_runs(id TEXT PRIMARY KEY,state TEXT,created INTEGER)');
    const saveDag=r=>db.prepare('REPLACE INTO dag_runs VALUES(?,?,?)').run(r.id,JSON.stringify(r),r.created);
    const findDag=id=>JSON.parse(db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id).state);
    const q=await queue({db,saveDag,findDag});
    const graph=structuredClone(WATCH_DAG);
    graph.nodes.find(n=>n.type==='github').maxAttempts=1;
    const run=stepDag(stepDag(createDagRun(graph,input),1),2);
    saveDag(run);
    const claim=await q.claim({worker:'reader',capabilities:['github']},3);
    if(expire)await q.reap(120004);
    else await q.complete({...claim,error:'Transient error'},5);
    assert.equal(findDag(run.id).status,'failed');
    assert.equal(db.prepare('SELECT count(*) n FROM leases').get().n,0);
    await assert.rejects(q.complete({...claim,value:'late'},120006),/Stale/);
    db.close();
  }
});
