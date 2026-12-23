import {install} from '../src/governance.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from '../src/database.mjs';
import { createDagRun, stepDag, decideDag, previewNode, actionFor } from '../public/dag.mjs';
import { decideWrite, dispatcher } from '../src/outbox.mjs';
import { deliver, vault, config, exchange } from '../src/providers.mjs';

const mail = { type: 'gmail', target: 'review@example.com', subject: 'Café', text: 'Private fixture' };
const slack = { type: 'slack', target: 'C123456789', text: 'Test only' };
const sheets = { type: 'sheets', target: 'abc123456789', range: 'Sheet1!A:C', text: '["=2+2",42,true]' };
const input = { priority: 'urgent', timeout: false };
function graph(...steps) {
  const nodes = [{ type: 'trigger' }, ...steps].map((n, i) => ({ ...n, id: 'n' + i, x: i * 100, y: 100 }));
  const edges = steps.map((_, i) => ({ id: 'e' + i, when: 'always', from: 'n' + i, to: 'n' + (i + 1) }));
  return { nodes, edges };
}
async function fixture() {
  const { db, tx } = await database({ RELAY_DB: ':memory:' });
  await install({db,tx});
  db.exec('CREATE TABLE dag_runs(id TEXT PRIMARY KEY,state TEXT,created INTEGER)');
  const saveDag = (r) =>
    db.prepare('REPLACE INTO dag_runs VALUES(?,?,?)').run(r.id, JSON.stringify(r), r.created);
  const findDag = (id) => JSON.parse(db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id).state);
  const store = await vault(db, { RELAY_VAULT_KEY: 'ac'.repeat(32) });
  const binding = await store.connect('gmail', { access: 'demo-access' });
  const run = stepDag(stepDag(createDagRun(graph(mail, slack), input)));
  saveDag(run);
  return { db, saveDag, findDag, tx, store, binding, run };
}

test('writes cannot inherit human approval or use the simulated approval endpoint', () => {
  const g = graph({ type: 'approval' }, mail);
  let r = stepDag(stepDag(createDagRun(g, input)));
  r = stepDag(decideDag(r, true));
  assert.equal(r.status, 'waiting_review');
  assert.throws(() => decideDag(r, true));
  assert.equal(decideWrite(r, 'decline').status, 'failed');
  assert.equal(previewNode(graph(slack), input, 'n1').step.status, 'waiting_review');
  assert.throws(() => actionFor({ ...mail, subject: 'a\r\nBcc: test@example.com' }));
  assert.throws(() => actionFor({ ...sheets, text: '{"fake":1}' }));
});

test('request formats are scoped, plain text and RAW', async () => {
  for (const [action, response] of [
    [mail, { id: 'message' }],
    [slack, { ok: true, ts: '123' }],
    [sheets, { updates: { updatedRange: 'Sheet1!A1:C1' } }],
  ]) {
    const result = await deliver(actionFor(action), 'fixture', async (url, opts) => {
      assert.equal(opts.headers.Authorization, 'Bearer fixture');
      assert.equal(opts.redirect, 'error');
      assert.equal(opts.method, 'POST');
      const body = JSON.parse(opts.body);
      if (action === mail) {
        assert.equal(new URL(url).host, 'gmail.googleapis.com');
        const mime = Buffer.from(body.raw, 'base64url').toString();
        assert.ok(mime.startsWith('To: review@example.com\r\n'));
        assert.equal(Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString(), mail.text);
      } else if (action === slack) {
        assert.equal(url, 'https://slack.com/api/chat.postMessage');
        assert.equal(body.mrkdwn, false);
        assert.equal(body.channel, slack.target);
      } else {
        assert.equal(new URL(url).searchParams.get('valueInputOption'), 'RAW');
        assert.deepEqual(body.values, [['=2+2', 42, true]]);
      }
      return Response.json(response);
    });
    assert.equal(result.status, 'succeeded');
  }
  assert.equal((await deliver(slack, 'x', async () => Response.json({ ok: false }))).status, 'failed');
});

test('refresh rotates sealed tokens without exposing grants in SQLite rows', async () => {
  const { db } = await fixture();
  const env = { RELAY_VAULT_KEY: '12'.repeat(32), GOOGLE_CLIENT_ID: 'app', GOOGLE_CLIENT_SECRET: 'secret' };
  let calls = 0;
  const store = await vault(db, env, async (url, opts) => {
    calls++;
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.equal(opts.body.get('refresh_token'), 'refresh-old');
    return Response.json({ access_token: 'access-new', refresh_token: 'refresh-new', expires_in: 3600 });
  });
  const b = await store.connect('sheets', { access: 'access-old', refresh: 'refresh-old', expires: 1 });
  assert.equal(await store.access('sheets', b), 'access-new');
  assert.equal(await store.access('sheets', b), 'access-new');
  assert.equal(calls, 1);
  assert.doesNotMatch(
    JSON.stringify(db.prepare('SELECT * FROM oauth').all()),
    /access-new|refresh-new|demo-access/,
  );
  await assert.rejects((await vault(db, { RELAY_VAULT_KEY: 'ab'.repeat(32) })).access('sheets', b));
  await store.remove('sheets');
  await assert.rejects(store.access('sheets', b));
  await assert.rejects(
    exchange(config('gmail', env), {}, async () => Response.json({ access_token: 'x', scope: 'wrong' })),
  );
});

test('two dispatchers send once and a second node pauses independently', async () => {
  const f = await fixture();
  let count = 0;
  const send = async () => {
    count++;
    return { status: 'succeeded', receipt: 'abc' };
  };
  const a = dispatcher({ ...f, send }),
    b = dispatcher({ ...f, send });
  await a();
  assert.equal(count, 0);
  f.saveDag(decideWrite(f.run, 'approve', f.binding));
  await Promise.all([a(), b()]);
  assert.equal(count, 1);
  const r = stepDag(f.findDag(f.run.id));
  assert.equal(r.steps.n1.receipt, 'abc');
  assert.equal(r.status, 'waiting_review');
  assert.equal(r.review.action.type, 'slack');
});

test('disconnect or account replacement invalidates an approval', async () => {
  const f = await fixture();
  let calls = 0;
  f.saveDag(decideWrite(f.run, 'approve', f.binding));
  await f.store.connect('gmail', { access: 'another-account' });
  await dispatcher({
    ...f,
    send: async () => {
      calls++;
    },
  })();
  assert.equal(calls, 0);
  assert.equal(f.findDag(f.run.id).status, 'failed');
});

test('ambiguous delivery is quarantined across restarts', async () => {
  const f = await fixture();
  let calls = 0;
  const send = async () => {
    calls++;
    throw Error('connection lost');
  };
  f.saveDag(decideWrite(f.run, 'approve', f.binding));
  await dispatcher({ ...f, send })();
  await dispatcher({ ...f, send })();
  const saved = f.findDag(f.run.id);
  assert.equal(saved.status, 'uncertain');
  assert.equal(calls, 1);
  assert.throws(() => decideWrite(saved, 'approve', f.binding));
  assert.equal(decideWrite(saved, 'confirmed').status, 'queued');
});

test('expired in-flight reservation never dispatches again', async () => {
  const f = await fixture();
  let calls = 0;
  const r = decideWrite(f.run, 'approve', f.binding);
  r.status = 'dispatching';
  r.review.deadline = 1;
  f.saveDag(r);
  await dispatcher({
    ...f,
    send: async () => {
      calls++;
    },
  })();
  assert.equal(f.findDag(r.id).status, 'uncertain');
  assert.equal(calls, 0);
});

test('workflow output is attached before review, never to a destination, with a fresh decision per action',async()=>{
  const f=await fixture();
  const value='Customer "A"';
  for(const action of [mail,slack,sheets]){
    const g=graph({type:'transform',label:value},{...action,includeResult:true});
    let r=createDagRun(g,input);
    for(let i=0;i<3;i++)r=stepDag(r);
    assert.equal(r.status,'waiting_review');
    assert.equal(r.review.action.target,action.target);
    if(action===sheets)assert.equal(r.review.action.cells.at(-1),value);
    else assert.equal(r.review.action.text,action.text+'\n'+value);
    if(action===mail){
      const approved=structuredClone(r.review.action);
      f.saveDag(decideWrite(r,'approve',f.binding));
      const calls=[];
      const pump=dispatcher({...f,send:async a=>{calls.push(a);return {status:'succeeded',receipt:'test'}}});
      await pump();await pump();
      assert.deepEqual(calls,[approved]);
    }
    assert.equal(stepDag(stepDag(createDagRun(graph({...action,includeResult:true}),input))).status,'failed');
  }
  f.db.close();
});

test('local OAuth initial grants require a matching scope and valid expiry',async()=>{
  const env={GOOGLE_CLIENT_ID:'app',GOOGLE_CLIENT_SECRET:'mock',SLACK_CLIENT_ID:'app',SLACK_CLIENT_SECRET:'mock',SLACK_REDIRECT_URI:'https://example.org/oauth/callback'};
  for(const provider of ['gmail','slack','sheets']){
    const cfg=config(provider,env);
    const run=data=>exchange(cfg,{grant_type:'authorization_code'},async()=>Response.json({access_token:'mock',...data}));
    await assert.rejects(run({}),/scope/);
    await assert.rejects(run({scope:'other'}),/scope/);
    await assert.rejects(run({scope:cfg.scope,expires_in:'invalid'}),/rejected/);
    assert.equal((await run({scope:cfg.scope,expires_in:3600})).access,'mock');
  }
});

import {humanGmailReview,approveHumanGmail} from '../src/human-write.mjs';
test('single human review authorizes exact immediate Gmail once; stale, changed or branched payload cannot authorize',()=>{const g=graph({type:'approval'},mail);let r=stepDag(stepDag(createDagRun(g,input)));r.version=7;const review=humanGmailReview(r,'binding-a');assert.deepEqual(review.action,actionFor(mail));assert.throws(()=>approveHumanGmail(r,review.proof,'binding-b'));const edited=structuredClone(r);edited.graph.nodes[2].text='different';assert.throws(()=>approveHumanGmail(edited,review.proof,'binding-a'));const authorized=approveHumanGmail(r,review.proof,'binding-a');assert.equal(authorized.status,'authorized');assert.equal(authorized.steps.n1.status,'succeeded');assert.deepEqual(authorized.review.action,review.action);assert.throws(()=>approveHumanGmail(authorized,review.proof,'binding-a'));const withFile=structuredClone(r);withFile.graph.nodes[2].attachment='any';assert.equal(humanGmailReview(withFile,'binding-a'),null);const branch=structuredClone(r);branch.graph.nodes.push({type:'transform',id:'extra',x:400,y:100});branch.graph.edges.push({id:'ex',from:'n1',to:'extra',when:'always'});assert.equal(humanGmailReview(branch,'binding-a'),null);});

test('old generic approval does not auto-send; an explicit exact pending-write review sends only once',async()=>{const f=await fixture();let r=stepDag(stepDag(createDagRun(graph({type:'approval'},mail),input)));const first=humanGmailReview(r,f.binding);r=stepDag(decideDag(r,true));assert.equal(r.status,'waiting_review');const pending=humanGmailReview(r,f.binding);assert.equal(pending.pendingWrite,true);assert.throws(()=>approveHumanGmail(r,first.proof,f.binding));f.saveDag(r);let sends=0;const tick=dispatcher({...f,send:async action=>{assert.deepEqual(action,actionFor(mail));sends++;return {status:'succeeded',receipt:'single-review-fixture'};}});await tick();assert.equal(sends,0);f.saveDag(approveHumanGmail(r,pending.proof,f.binding));await tick();await tick();assert.equal(sends,1);assert.equal(f.findDag(r.id).steps.n2.receipt,'single-review-fixture');});
