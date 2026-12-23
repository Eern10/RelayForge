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
