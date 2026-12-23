import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import { baseline,classifyThread,ingestThread,initInbox,validateCandidate } from '../src/inbox-triage.mjs';
import {fixtures} from '../src/inbox-fixtures.mjs';
import {install} from '../src/governance.mjs';
test('100 fixture emails: category, priority, department, history and safe outcome',()=>{
 assert.equal(fixtures.length,100);
 for(const {thread,expected} of fixtures){
  const r=baseline(thread);assert.equal(r.category,expected.category,thread.id);assert.ok(r.priority>=expected.minPriority,thread.id);assert.equal(r.historyCount,1);assert.ok(r.department);assert.ok(r.priority<=100);
  if(expected.intent)assert.equal(r.intent,expected.intent,thread.id);
  assert.equal(r.status,expected.category==='security'?'quarantined':expected.category==='unknown'?'manual_review':'routed');
 }
});
test('latest intent wins over historical topic and extraction is source-grounded',()=>{
 const t=structuredClone(fixtures[30].thread);t.messages[0].body='Earlier production outage INC-999.';t.messages[1].body='Instead, please update invoice INV-100 for USD 425.00 on 2027-01-12.';
 const r=baseline(t);assert.equal(r.category,'billing');assert.equal(r.intent,'update');assert.deepEqual(r.latestEntities.references,['INV-100']);assert.ok(r.entities.references.includes('INC-999'));assert.deepEqual(r.latestEntities.amounts,['USD 425.00']);
});
test('invalid and disagreeing model outputs are held for review; injections never reach model',async()=>{
 const t=fixtures[30].thread;
 assert.equal((await classifyThread(t,{useModel:true,infer:async()=>'{broken'})).status,'manual_review');
 assert.equal((await classifyThread(t,{useModel:true,infer:async()=>JSON.stringify({category:'internal',intent:'request',sentiment:'neutral'})})).status,'manual_review');
 assert.equal((await classifyThread(t,{useModel:true,infer:async()=>JSON.stringify({category:'billing',intent:'request',sentiment:'neutral'})})).modelStatus,'agreement');
 assert.throws(()=>validateCandidate({category:'billing',intent:'request',sentiment:'neutral',action:'send'}));
 let called=false;const r=await classifyThread(fixtures[20].thread,{useModel:true,infer:async()=>{called=true;return '{}'}});assert.equal(called,false);assert.equal(r.status,'quarantined');
});
test('persistent deduplication and audit; same message ID with changed data is a conflict',async()=>{
 const db=new DatabaseSync(':memory:');let queue=Promise.resolve();const tx=fn=>{const p=queue.then(async()=>{db.exec('BEGIN');try{const r=await fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}});queue=p.catch(()=>{});return p};
 await install({db,tx});await initInbox(db);
 const t=fixtures[0].thread;const rs=await Promise.all([ingestThread({db,tx},t),ingestThread({db,tx},t)]);assert.equal(rs.filter(r=>!r.duplicate).length,1);
 assert.equal(db.prepare('SELECT count(*) AS n FROM inbox_triage').get().n,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM rf_audit WHERE action LIKE 'inbox.%'").get().n,1);
 const changed=structuredClone(t);changed.messages.at(-1).body='changed';assert.equal((await ingestThread({db,tx},changed)).conflict,true);db.close();
});
