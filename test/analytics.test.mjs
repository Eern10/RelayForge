import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from '../src/analytics.mjs';
test('analytics distinguish recovery, model attempts, review delay and unknown cost without payloads',()=>{
 const sample=summarize([{id:'x',status:'succeeded',events:[
  {type:'agent',kind:'claimed',provider:'deterministic-test',message:'private'},
  {type:'agent',kind:'failover',node:'a',at:4},
  {type:'approval',kind:'waiting',node:'b',at:50},
  {type:'approval',kind:'succeeded',node:'b',at:125}]},
  {id:'y',status:'uncertain',events:[{type:'slack',kind:'uncertain',node:'c',at:200}]},
  {id:'z',created:100,status:'waiting_worker',events:[]}],2,300);
 assert.equal(sample.stats.recovered,1);assert.equal(sample.stats.meanApprovalMs,75);
 assert.equal(sample.stats.modelAttempts['deterministic-test'],1);
 assert.equal(sample.stats.duplicates,2);assert.equal(sample.stats.cost,null);
 assert.equal(sample.waiting[0].age,200);
 assert.equal(sample.evidence[0].event,'failover');
 assert.match(sample.evidence[1].advice,/Reconcile/);
 assert.doesNotMatch(JSON.stringify(sample),/private/);
 assert.equal(summarize([],0).stats.meanApprovalMs,null);
});
