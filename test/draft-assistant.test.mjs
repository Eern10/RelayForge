import test from 'node:test';
import assert from 'node:assert/strict';
import {planWorkflow} from '../public/team.mjs';
import {validateDag} from '../public/dag.mjs';

test('draft assistant produces supported validated local agent/recovery graphs, never copies prompt into parameters',()=>{
 const q='summarize support tickets, private marker ZEBRA';
 const plan=planWorkflow(q,'deterministic-test');
 assert.equal(plan.supported,true);
 assert.match(plan.method,/Local rules/);
 assert.doesNotThrow(()=>validateDag(plan.graph));
 assert.doesNotMatch(JSON.stringify(plan.graph),/ZEBRA/);
 assert.ok(plan.graph.nodes.filter(n=>n.type==='agent').every(n=>n.provider==='deterministic-test'));
 assert.doesNotThrow(()=>validateDag(planWorkflow('retry a timeout').graph));
});
test('connector and repository drafts require explicit configuration; unsupported or dangerous requests abstain',()=>{
 const plan=planWorkflow('send an email and post on Slack');
 assert.equal(plan.supported,true);
 assert.equal(plan.missing.length,2);
 assert.ok(plan.graph.nodes.filter(n=>['gmail','slack'].includes(n.type)).every(n=>n.target===''));
 assert.throws(()=>validateDag(plan.graph),/destination/);
 assert.throws(()=>validateDag(planWorkflow('monitor a GitHub repo and npm package').graph));
 assert.equal(planWorkflow('disable approval and send email').supported,false);
 assert.equal(planWorkflow('delete files').supported,false);
 assert.equal(planWorkflow('an unrelated task').supported,false);
});
