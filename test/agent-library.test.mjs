import test from 'node:test';
import assert from 'node:assert/strict';
import {changeAgent,publishAgent,chatAgent} from '../src/agent-library.mjs';
const spec={name:'Support analyst',instructions:'Summarize evidence; abstain if missing.',provider:'apple',tool:'provided-evidence'};
test('agent drafts preserve published version, reject stale or unapproved changes',()=>{
 let state=changeAgent([],spec);const a=state[0];assert.equal(a.published,null);
 assert.throws(()=>publishAgent(state,{id:a.id,base:1,confirm:false}));
 state=publishAgent(state,{id:a.id,base:1,confirm:true});
 state=changeAgent(state,{...spec,name:'Updated analyst',id:a.id,base:1});
 assert.equal(state[0].published.spec.name,spec.name);assert.equal(state[0].revision,2);
 assert.throws(()=>changeAgent(state,{...spec,id:a.id,base:1}));
 assert.throws(()=>publishAgent(state,{id:a.id,base:1,confirm:true}));
 state=publishAgent(state,{id:a.id,base:2,confirm:true});
 assert.equal(state[0].releases.length,2);assert.equal(state[0].releases[0].spec.name,spec.name);
 assert.throws(()=>changeAgent([], {...spec,tool:'http'}));
});
test('agent chat uses only bounded supplied evidence and a selected adapter',async()=>{
 const mock=async input=>{assert.equal(input.provider,'apple');assert.deepEqual(JSON.parse(input.evidence).values,['test evidence']);assert.match(input.task,/Question: What happened/);return 'Test answer';};
 const r=await chatAgent(spec,'What happened?','test evidence',mock);assert.equal(r.text,'Test answer');assert.equal(r.verified,false);
 await assert.rejects(()=>chatAgent(spec,'x'.repeat(201),'test evidence',mock));
 await chatAgent({...spec,tool:'none'},'Question','ignored',async input=>{assert.deepEqual(JSON.parse(input.evidence).values,[]);return 'No evidence';});
});

import {publishedReleases,verifyAgentPins,evaluateCandidate,promoteEvaluated} from '../src/agent-library.mjs';
test('published pins are immutable across edits and validated at workflow save',()=>{
 let state=changeAgent([],spec);const id=state[0].id;
 state=publishAgent(state,{id,base:1,confirm:true});
 const node={type:'agent',agentRelease:{id,revision:1},task:spec.instructions,provider:'apple',tool:'upstream',memory:0};
 verifyAgentPins({nodes:[node]},state);
 state=changeAgent(state,{...spec,instructions:'Revised instructions',id,base:1});
 state=publishAgent(state,{id,base:2,confirm:true});
 assert.equal(publishedReleases(state).length,2);verifyAgentPins({nodes:[node]},state);
 assert.throws(()=>verifyAgentPins({nodes:[{...node,task:'forged'}]},state));
 assert.throws(()=>verifyAgentPins({nodes:[{...node,agentRelease:{id,revision:99}}]},state));
});
test('RSI evaluates synthetic rubrics, requires improvement without regression, rejects stale promotion',async()=>{
 let state=changeAgent([],spec);const id=state[0].id;state=publishAgent(state,{id,base:1,confirm:true});
 state=changeAgent(state,{...spec,instructions:'Candidate: cite IDs and state uncertainty',id,base:1});
 const mock=async input=>input.task.includes('Candidate:')?(input.task.includes('RF-TEST-42')?'RF-TEST-42 timed out; no receipt.':'Outcome unknown; no evidence.'):'No evidence.';
 const evaluation=await evaluateCandidate(state[0],mock);
 assert.equal(evaluation.baseline,1);assert.equal(evaluation.candidate,2);assert.equal(evaluation.eligible,true);
 assert.throws(()=>promoteEvaluated(state,{id,base:2,confirm:true}));
 state[0].evaluation=evaluation;
 assert.throws(()=>promoteEvaluated(state,{id,base:2,confirm:false}));
 assert.throws(()=>promoteEvaluated(state,{id,base:1,confirm:true}));
 const promoted=promoteEvaluated(state,{id,base:2,confirm:true});assert.equal(promoted[0].published.revision,2);
 assert.equal(promoted[0].releases[0].revision,1);
 let stale=changeAgent(state,{...spec,id,base:2});
 assert.throws(()=>promoteEvaluated(stale,{id,base:3,confirm:true}));
});
