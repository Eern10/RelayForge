import test from 'node:test';
import assert from 'node:assert/strict';
import {gmailDeliveryState} from '../public/dag-ui.mjs';
import {DEFAULT_DAG,validateDag,createDagRun,stepDag,decideDag,completeMailIntake,previewNode} from '../public/dag.mjs';
const clone=()=>structuredClone(DEFAULT_DAG);
function until(r,status){for(let i=0;i<100&&!status.includes(r.status);i++)r=stepDag(r,Date.now()+2000+i*1000);return r}
test('DAG branches skip inactive path; merge waits and runs once',()=>{let r=createDagRun(clone(),{priority:'urgent',timeout:false});r=until(r,['waiting_approval','failed']);assert.equal(r.status,'waiting_approval');assert.equal(r.steps.standard.status,'skipped');assert.equal(r.steps.urgent.status,'succeeded');assert.deepEqual(r.steps.join.output.values,['Urgent lane']);assert.equal(r.steps.join.attempts,1);assert.equal(r.effects.length,0);r=until(decideDag(r,true),['succeeded','failed']);assert.equal(r.status,'succeeded');assert.equal(r.effects.length,1);assert.deepEqual(stepDag(r),r)});
test('DAG retry persists without replaying upstream steps',()=>{let r=createDagRun(clone(),{priority:'standard',timeout:true});r=until(r,['retry_wait']);assert.equal(r.steps.lookup.attempts,1);assert.equal(r.steps.start.attempts,1);assert.equal(stepDag(r,r.due-1),r);r=JSON.parse(JSON.stringify(r));r=until(r,['waiting_approval','failed']);assert.equal(r.steps.lookup.attempts,2);assert.equal(r.steps.start.attempts,1);assert.equal(r.steps.urgent.status,'skipped');assert.equal(r.steps.standard.attempts,1);r=until(decideDag(r,true),['succeeded','failed']);assert.equal(r.effects.length,1)});
test('Reject cycle, dangling node, invalid edge and missing branch',()=>{let g=clone();g.edges.push({id:'cycle',from:'result',to:'route',when:'always'});assert.throws(()=>validateDag(g),/Cycle/);g=clone();g.nodes.push({id:'loose',type:'transform',x:0,y:0});assert.throws(()=>validateDag(g),/connected/);g=clone();g.edges[0].when='true';assert.throws(()=>validateDag(g),/condition/);g=clone();g.edges=g.edges.filter(e=>e.id!=='e2');assert.throws(()=>validateDag(g),/connected|branches/)});
test('Declining approval never creates effect',()=>{let r=until(createDagRun(clone(),{priority:'urgent',timeout:false}),['waiting_approval']);r=decideDag(r,false);assert.equal(r.status,'failed');assert.equal(r.effects.length,0)});
test('Bypassing approval in edited graph still blocks effect',()=>{const g=clone();g.nodes=g.nodes.filter(n=>n.id!=='approve');g.edges=g.edges.filter(e=>e.from!=='approve'&&e.to!=='approve');g.edges.push({id:'bypass',from:'lookup',to:'result',when:'always'});let r=until(createDagRun(g,{priority:'urgent',timeout:false}),['succeeded','failed']);assert.equal(r.status,'failed');assert.equal(r.effects.length,0)});
test('Graph edits cannot change an already-created run',()=>{const g=clone();const r=createDagRun(g,{priority:'urgent',timeout:false});g.nodes[0].label='changed';assert.equal(r.graph.nodes[0].label,undefined)});

test('preview excludes siblings and respects the configured priority',()=>{
 const graph=clone();
 graph.nodes[1].match='standard';
 const input={priority:'standard',timeout:true};
 const preview=previewNode(graph,input,'urgent');
 assert.deepEqual(preview.trace,['start · succeeded','route · succeeded','urgent · succeeded']);
 assert.equal(previewNode(graph,input,'standard').step.status,'skipped');
 assert.equal(previewNode(graph,input,'lookup').step.attempts,2);
 const gated=previewNode(graph,input,'result');
 assert.equal(gated.step.status,'pending');
 assert.equal(gated.trace.at(-1),'approve · waiting');
 graph.nodes[1].match='invalid';
 assert.throws(()=>validateDag(graph),/priority/);
});

test('editable Gmail intake cannot run in preview, only coordinator completion reaches human gate',()=>{const graph={nodes:[{id:'start',type:'trigger',x:0,y:10},{id:'read',type:'mail_intake',x:200,y:10},{id:'human',type:'approval',x:400,y:10},{id:'record',type:'effect',x:600,y:10}],edges:[['start','read'],['read','human'],['human','record']].map(([from,to],i)=>({id:'mail'+i,from,to,when:'always'}))};const input={priority:'standard',timeout:false};let r=until(createDagRun(graph,input),['waiting_mail']);assert.equal(previewNode(graph,input,'read').step.status,'waiting_mail');assert.equal(r.steps.human.status,'pending');assert.equal(r.effects.length,0);assert.equal(completeMailIntake(r).status,'failed');r=until(completeMailIntake(r,{total:3,review:1,quarantine:2,drafts:0}),['waiting_approval']);assert.equal(r.steps.read.status,'succeeded');assert.equal(r.effects.length,0);assert.equal(decideDag(r,false).status,'failed');r=until(decideDag(r,true),['succeeded','failed']);assert.equal(r.status,'succeeded');assert.equal(r.effects.length,1);});

test('Gmail delivery needs matching evidence and a bounce overrides confirmation', () => {
  const step = {status: 'succeeded'};
  assert.equal(gmailDeliveryState(step), 'missing');
  step.receipt = 'abcd1234';
  step.recipientConfirmation = {receipt: 'abcd5678'};
  assert.equal(gmailDeliveryState(step), 'unverified');
  step.recipientConfirmation.receipt = step.receipt;
  assert.equal(gmailDeliveryState(step), 'operator');
  step.delivery = {status: 'recipient_inbox_confirmed'};
  assert.equal(gmailDeliveryState(step), 'inbox');
  step.delivery.status = 'bounced';
  assert.equal(gmailDeliveryState(step), 'bounced');
});
