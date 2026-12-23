import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { DEFAULT_DAG, createDagRun, stepDag, decideDag } from '../public/dag.mjs';

test('public lab contains only static files and uses the studio engine when the separate historical checkout exists',{skip:!existsSync('community/web/dag.mjs')},()=>{
  assert.deepEqual(readdirSync('community/web').sort(),['dag.mjs','index.html','lab.css','lab.js']);
  assert.deepEqual(readFileSync('community/web/dag.mjs'),readFileSync('public/dag.mjs'));
});
for(const approve of [true,false]) test('public retry and operator decision '+approve,()=>{
  const graph=structuredClone(DEFAULT_DAG);
  graph.nodes[1].match='standard';
  graph.nodes[2].label='Custom output';
  let r=createDagRun(graph,{priority:'standard',timeout:true});
  for(let i=0;i<15 && r.status!=='waiting_approval';i++) r=stepDag(r,Date.now()+i*600);
  assert.equal(r.status,'waiting_approval');
  assert.equal(r.steps.lookup.attempts,2);
  assert.equal(r.steps.approve.output.values[0],'Custom output');
  assert.equal(r.effects.length,0);
  r=stepDag(decideDag(r,approve));
  assert.equal(r.effects.length,approve?1:0);
  assert.equal(r.status,approve?'succeeded':'failed');
});
