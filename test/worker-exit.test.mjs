import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from '../src/database.mjs';
import { queue } from '../src/queue.mjs';
import { createDagRun, stepDag, decideDag } from '../public/dag.mjs';

async function fixture(t, task = { type: 'summary' }) {
  const { db, tx } = await database({ RELAY_DB: ':memory:' });
  t.after(() => db.close());
  db.exec('CREATE TABLE dag_runs(id TEXT PRIMARY KEY, state TEXT, created INTEGER)');
  const saveDag = r => db.prepare('REPLACE INTO dag_runs VALUES(?,?,?)').run(r.id, JSON.stringify(r), r.created);
  const findDag = id => JSON.parse(db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id).state);
  const jobs = await queue({ db, saveDag, findDag });
  const nodes = [{type:'trigger'}, task, {type:'approval'}, {type:'effect'}]
    .map((n, i) => ({ ...n, id: 'n'+i, x: i*150, y: 50 }));
  const edges = nodes.slice(1).map((n, i) => ({ id: 'e'+i, from: nodes[i].id, to: n.id, when: 'always' }));
  const run = createDagRun({nodes, edges}, {priority:'standard', timeout:false});
  saveDag(stepDag(stepDag(run, 1), 2));
  const claim = (worker, now) => tx(() => jobs.claim({worker, capabilities:['summary','agent-test','agent','github','npm']}, now));
  const exit = (worker, now) => tx(() => jobs.localExit(worker, now));
  const complete = (job, now) => tx(() => jobs.complete({value:'result', ...job}, now));
  return { db, tx, jobs, claim, exit, complete, read: () => findDag(run.id) };
}

test('confirmed exit fences a renewed lease, preserves checkpoints and still requires approval', async t => {
  const f = await fixture(t);
  const first = await f.claim('dead', 3);
  const checkpoint = f.read().steps.n0;
  await f.jobs.renew(first, 1000);
  await f.exit('other', 1100);
  assert.equal(await f.claim('peer', 1200), null);
  await f.exit('dead', 1300);
  await assert.rejects(f.jobs.renew(first, 1301), /Stale/);
  await assert.rejects(f.complete(first, 1301), /Stale/);
  const [next, loser] = await Promise.all([f.claim('peer', 1302), f.claim('third', 1302)]);
  assert.equal(loser, null);
  assert.notEqual(next.lease, first.lease);
  await f.exit('dead', 1303);
  await assert.rejects(f.complete(first, 1304), /Stale/);
  await f.complete({...next, approved:true}, 1305);
  await assert.rejects(f.complete(next, 1306), /Stale/);
  const done = f.read();
  await f.exit('peer', 1307);
  assert.deepEqual(f.read(), done);
  assert.deepEqual(done.steps.n0, checkpoint);
  assert.deepEqual(done.steps.n1.output.values, ['result']);
  assert.equal(done.events.filter(e => e.kind === 'worker_exit').length, 1);
  const paused = stepDag(done, 1308);
  assert.equal(paused.status, 'waiting_approval');
  assert.deepEqual(paused.effects, []);
  assert.deepEqual(decideDag(paused, false).effects, []);
  const approved = stepDag(decideDag(paused, true), 1309);
  assert.deepEqual(approved.effects, [done.id + ':n3']);
  assert.deepEqual(stepDag(approved, 1310), approved);
});

test('exit cannot reset attempt limits or shorten a scheduled retry', async t => {
  const f = await fixture(t, {type:'summary', maxAttempts:2});
  const first = await f.claim('first', 3);
  await f.complete({...first, error:'Transient error'}, 4);
  await f.exit('first', 5);
  assert.equal(await f.claim('second', 6), null);
  const second = await f.claim('second', 2004);
  await f.exit('second', 2005);
  assert.equal(f.read().status, 'failed');
  assert.equal(await f.claim('third', 2006), null);
  await assert.rejects(f.complete(second, 2007), /Stale/);
});

test('test adapter exit observes different-worker reserve and stops at two attempts', async t => {
  const f = await fixture(t, {type:'agent', provider:'deterministic-test', task:'Summarize'});
  const first = await f.claim('primary', 3);
  await f.exit('primary', 4);
  assert.equal(await f.claim('primary', 5), null);
  const reserve = await f.claim('peer', 6);
  assert.equal(reserve.task.reserve, true);
  await assert.rejects(f.complete(first, 7), /Stale/);
  await f.exit('peer', 8);
  assert.equal(f.read().status, 'failed');
  assert.equal(await f.claim('third', 9), null);
});

test('exit retains original leases for native subprocesses and external reads', async t => {
  for (const task of [{type:'agent', task:'Summarize'}, {type:'github', target:'example/repo'}, {type:'npm',target:'example'}]) {
    const f = await fixture(t, task);
    await f.claim('first', 3);
    const original = f.read();
    await f.exit('first', 4);
    assert.deepEqual(f.read(), original);
    assert.equal(await f.claim('peer', 5), null);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM leases').get().n, 1);
  }
});

test('rollback of exit cleanup restores both original lease and checkpoint', async t => {
  const f = await fixture(t);
  const first = await f.claim('first', 3);
  const original = f.read();
  await assert.rejects(f.tx(async () => {
    await f.jobs.localExit('first', 4);
    throw Error('rollback');
  }), /rollback/);
  assert.deepEqual(f.read(), original);
  assert.equal(await f.claim('peer', 5), null);
  await f.complete(first, 6);
});
