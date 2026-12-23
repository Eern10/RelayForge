import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { AGENT_ROUTES, validateDag } from '../public/dag.mjs';
import { teamWorkflow } from '../public/team.mjs';
import { agentEvidence } from '../src/evidence.mjs';

test('isolated coordinator and two workers hand off all five roles, restart at approval and deduplicate', {timeout:45000}, async t=>{
  const dir=mkdtempSync(join(tmpdir(),'relay-agents-'));
  let child, url;
  async function start(){
    child=spawn(process.execPath,['src/server.mjs'],{stdio:['ignore','pipe','inherit'],env:{
      HOME:dir, PATH:process.env.PATH, PORT:'0',RELAY_FIXTURE:'1', RELAY_WORKERS:'2', RELAY_DB:join(dir,'runs.sqlite'),
      RELAY_TEST_PROVIDER:'1', RELAY_TEST_PRIMARY_FAILURE:'1'
    }});
    const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(8000)});
    url=line.toString().trim().split(' ').at(-1);
  }
  async function stop(){
    if(child?.exitCode===null && !child.signalCode){child.kill();await once(child,'exit');}
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})});
  async function api(path='',body,status=200){
    const response=await fetch(url+'/api/dag'+path, body ? {
      method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'one-event'},body:JSON.stringify(body)
    } : {});
    const data=await response.json();
    assert.equal(response.status,status,data.error);
    return data;
  }
  await start();
  const graph=teamWorkflow('deterministic-test');
  const {id:base}=await api('/graph',{graph,base:(await api()).version});
  const input={priority:'urgent',timeout:false,base};
  const {id}=await api('/run',input,201);
  assert.equal((await api('/run',input)).id,id);
  await api('/run',{...input,priority:'standard'},400);
  let run;
  for(let i=0;i<150;i++){
    run=(await api()).runs[0];
    if(['waiting_approval','failed'].includes(run.status)) break;
    await wait(150);
  }
  assert.equal(run.status,'waiting_approval',JSON.stringify(run.events));
  for(const [i,[lead,backup]] of Object.entries(AGENT_ROUTES).entries()){
    const step=run.steps['agent'+i];
    const claims=run.events.filter(e=>e.node==='agent'+i && e.kind==='claimed');
    assert.deepEqual(claims.map(x=>x.agent),[lead,backup]);
    assert.notEqual(claims[0].worker,claims[1].worker);
    assert.equal(step.agent.completedBy,backup);
    assert.equal(step.agent.provider,'deterministic-test');
    assert.match(step.output.values.at(-1),new RegExp('inputs=1 · memory='+Math.min(i,2)));
  }
  assert.equal(run.effects.length,0);
  await stop();await start();
  assert.equal((await api('/run',input)).id,id);
  const decide='/run/'+id+'/decide';
  await api(decide,{approve:true});
  await api(decide,{approve:true},400);
  await wait(600);
  const {runs}=await api();
  assert.equal(runs.length,1);
  assert.equal(runs[0].status,'succeeded');
  assert.deepEqual(runs[0].effects,[id+':result']);
  assert.equal(runs[0].events.filter(e=>e.kind==='failover').length,5);
});

test('provider, evidence, retry and memory constraints fail closed',()=>{
  const graph=teamWorkflow();
  for(const bad of [{tool:'shell'},{memory:-1},{memory:5},{memory:1.2},{provider:'unknown'}]){
    const copy=structuredClone(graph);
    Object.assign(copy.nodes[2],bad);
    assert.throws(()=>validateDag(copy));
  }
  assert.throws(()=>validateDag({...graph,nodes:graph.nodes.map((n,i)=>i===2?{...n,type:'npm',target:'pg',maxAttempts:4}:n)}));
  const node=graph.nodes[2];
  const run={events:[],graph,steps:{[node.id]:{output:{priority:'urgent',values:['private','😀'.repeat(3000),'last']}}}};
  const evidence=agentEvidence(run,{...node,tool:'upstream'});
  assert.ok(Buffer.byteLength(evidence)<4800);
  assert.deepEqual(JSON.parse(evidence).values,['last']);
  assert.equal(JSON.parse(evidence).truncated,true);
  assert.deepEqual(JSON.parse(agentEvidence(run,{...node,tool:'none'})).values,[]);
});

test('the latest output controls a branch without implicitly approving an effect',async()=>{
  const {createDagRun,stepDag,DEFAULT_DAG}=await import('../public/dag.mjs');
  const graph=structuredClone(DEFAULT_DAG);
  graph.nodes.push({id:'input',type:'transform',label:'needs-review',x:0,y:0});
  graph.edges[0].to='input';
  graph.edges.push({id:'review',from:'input',to:'route',when:'always'});
  graph.nodes.find(n=>n.type==='route').contains='review';
  let r=createDagRun(graph,{priority:'standard',timeout:false});
  for(let i=0;i<12 && r.status==='queued';i++)r=stepDag(r);
  assert.equal(r.steps.urgent.status,'succeeded');
  assert.equal(r.steps.standard.status,'skipped');
  assert.equal(r.status,'waiting_approval');
  assert.equal(r.effects.length,0);
});

test('production cannot advertise synthetic inference and unknown providers fail closed',async()=>{
  const {modelCapabilities,inferModel}=await import('../src/models.mjs');
  assert.equal(modelCapabilities({NODE_ENV:'production',RELAY_TEST_PROVIDER:'1'}).includes('agent-test'),false);
  await assert.rejects(inferModel({provider:'remote'}),/unavailable/);
  if(process.platform==='linux')assert.equal(modelCapabilities().includes('agent'),false);
});
