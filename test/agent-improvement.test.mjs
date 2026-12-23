import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {queue} from '../src/queue.mjs';
import {createDagRun,stepDag} from '../public/dag.mjs';
import {infer,newRun,BASE_GRAPH} from '../public/core.mjs';
import {initialPolicyState,proposeRevision,promoteRevision,rollbackRevision,evaluatePolicy} from '../src/improvement.mjs';
async function fixture(role='Wanda') {
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE dag_runs(id TEXT PRIMARY KEY,state TEXT,created INTEGER)');
 const saveDag=r=>db.prepare('REPLACE INTO dag_runs VALUES(?,?,?)').run(r.id,JSON.stringify(r),r.created);
 const findDag=id=>JSON.parse(db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id).state);
 const q=await queue({db,saveDag,findDag});
 const graph={nodes:[{id:'trigger',type:'trigger',x:0,y:0},{id:'review',type:'agent',task:'Summarize verified inputs',agentRole:role,x:100,y:0}],edges:[{id:'edge',from:'trigger',to:'review',when:'always'}]};
 const r=stepDag(stepDag(createDagRun(graph,{priority:'standard',timeout:false}),1),2);saveDag(r);return {q,db,r,find:()=>findDag(r.id)};
}
const worker=id=>({worker:id,capabilities:['agent']});
test('explicit error triggers named reserve on different worker; stale lease fenced and exactly one result accepted',async()=>{
 const f=await fixture();try{
 const p=await f.q.claim(worker('primary'),3);assert.equal(p.task.agent,'Wanda');
 await f.q.complete({...p,error:'Model unavailable'},4);assert.equal(await f.q.claim(worker('primary'),5),null);
 assert.equal(await f.q.claim({worker:'incompatible',capabilities:['summary']},6),null);
 const b=await f.q.claim(worker('backup'),7);assert.equal(b.task.agent,'Doctor Strange');assert.equal(b.task.reserve,true);
 await assert.rejects(f.q.complete({...p,value:'late'},8),/Stale/);
 await f.q.complete({...b,value:'verified'},9);await assert.rejects(f.q.complete({...b,value:'duplicate'},10),/Stale/);
 const state=f.find();assert.deepEqual(state.steps.review.output.values,['verified']);assert.equal(state.steps.review.output.approved,false);assert.equal(state.steps.review.agent.completedBy,'Doctor Strange');assert.equal(state.events.find(e=>e.kind==='failover').worker,'backup');
 }finally{f.db.close()}
});
test('lease expiry triggers reserve and secondary failure stops instead of retrying indefinitely',async()=>{
 const f=await fixture('Stark');try{const p=await f.q.claim(worker('a'),3);assert.equal(p.task.agent,'Stark');const b=await f.q.claim(worker('b'),120004);assert.equal(b.task.agent,'Shuri');await f.q.complete({...b,error:'Model unavailable'},120005);assert.equal(f.find().status,'failed');assert.equal(await f.q.claim(worker('c'),120006),null);}finally{f.db.close()}
});
test('reserve unavailable or initial capacity absent fails in bounded time',async()=>{
 const f=await fixture();try{const p=await f.q.claim(worker('a'),3);await f.q.complete({...p,error:'Model unavailable'},4);await f.q.reap(45005);assert.equal(f.find().status,'failed');}finally{f.db.close()}
 const second=await fixture();try{await second.q.reap(120003);assert.equal(second.find().status,'failed')}finally{second.db.close()}
});
test('three guarded iterations improve independent holdout monotonically and converge',()=>{
 let s=initialPolicyState('v2');const scores=[];
 for(let i=0;i<3;i++){const p=proposeRevision(s);scores.push(p.baseline.passed);assert.equal(p.candidate.eligible,true);assert.throws(()=>promoteRevision(s,'wrong',true));assert.throws(()=>promoteRevision(s,p.candidate.token,false));s=promoteRevision(s,p.candidate.token,true);assert.throws(()=>promoteRevision(s,p.candidate.token,true));}
 const p=proposeRevision(s);assert.deepEqual([...scores,p.baseline.passed],[8,9,10,11]);assert.equal(p.candidate,null);assert.equal(p.baseline.unsafeClaims,0);assert.equal(p.baseline.unsupportedClaims,0);assert.equal(s.audit.length,3);assert.equal(infer('request deadline exceeded',p.active.id,p.active.rules),'TIMEOUT');assert.equal(infer('maybe access denied',p.active.id,p.active.rules),'UNKNOWN');
});
test('rollback retains immutable versions and old running policy snapshots',()=>{
 let s=initialPolicyState('v2');const original=newRun(BASE_GRAPH,'normal',s.active,[]);let p=proposeRevision(s);s=promoteRevision(s,p.candidate.token,true);assert.throws(()=>rollbackRevision(s,'v1',true));assert.throws(()=>rollbackRevision(s,'v2',false));s=rollbackRevision(s,'v2',true);assert.equal(s.versions.length,3);assert.equal(original.policy,'v2');assert.deepEqual(original.policyRules,[]);assert.equal(s.audit.at(-1).action,'rollback');p=proposeRevision(s);assert.equal(p.candidate.id,'v4');assert.throws(()=>evaluatePolicy('v3',['unknown']));
});

test('ambiguous learned rules abstain',()=>{assert.equal(infer('access denied and deadline exceeded','v5',['deadline','access','quota']),'UNKNOWN')});

test('agent heartbeats have a hard limit and a mismatched worker cannot complete',async()=>{
 const f=await fixture();
 try{
  const first=await f.q.claim(worker('a'),3);
  await assert.rejects(f.q.complete({...first,worker:'b',value:'invalid'},4),/Stale/);
  await f.q.renew({...first,worker:'a'},90000);
  const next=await f.q.claim(worker('b'),120004);
  assert.equal(next.task.reserve,true);
  await assert.rejects(f.q.complete({...first,worker:'a',value:'late'},120005),/Stale/);
 }finally{f.db.close()}
});
