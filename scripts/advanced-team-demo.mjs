// Capture only a real isolated RelayForge run; the test worker adapter forces a primary failure in each pair.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { AGENT_ROUTES } from '../public/dag.mjs';
const dir='.local/advanced-team';mkdirSync(dir,{recursive:true,mode:0o700});
const server=spawn(process.execPath,['scripts/isolated-centre.mjs'],{stdio:['ignore','pipe','inherit']});let browser;
try{
 let url;for await(const line of createInterface({input:server.stdout})){if(line.startsWith('RelayForge Studio: ')){url=line.split(' ').at(-1);break;}}
 assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);assert.notEqual(url,'http://127.0.0.1:4173');
 browser=await chromium.launch({channel:'chrome'});const p=await browser.newPage({viewport:{width:1920,height:1200},reducedMotion:'reduce'});p.setDefaultTimeout(30000);
 await p.goto(url+'/#builder');const button=name=>p.getByRole('button',{name,exact:true});
 await p.waitForFunction(async()=> (await (await fetch('/api/dag')).json()).workers.length===2);
 await button('Advanced agent review').click();await button('Fit view').click();
 assert.equal(await p.locator('.dag-node').count(),10);await button('Save workflow').click();
 await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:dir+'/advanced-workflow-preview.png'});
 await button('▶ Run saved graph').click();await button('Approve human step').waitFor({timeout:60000});
 const run=async()=> (await (await p.request.get(url+'/api/dag')).json()).runs[0];let r=await run();
 assert.equal(r.status,'waiting_approval');assert.equal(r.effects.length,0);assert.equal(r.events.filter(e=>e.kind==='failover').length,5);
 for(const n of r.graph.nodes.filter(n=>n.type==='agent')){
  assert.equal(r.steps[n.id].agent.completedBy,AGENT_ROUTES[n.agentRole]);assert.equal(r.steps[n.id].agent.failover,true);
  const row=p.locator('.dag-agent-evidence-row[data-node-id="'+n.id+'"]');
  assert.match(await row.innerText(),/Primary · Attempted/);assert.match(await row.innerText(),/Reserve · Completed/);
 }
 await p.locator('.dag-agent-evidence').screenshot({path:dir+'/advanced-agent-evidence.png'});
 await p.locator('.dag-canvas').screenshot({path:dir+'/advanced-workflow-execution.png'});
 p.once('dialog',d=>d.accept());await button('Approve human step').click();await p.getByText('succeeded · 1 simulated effects recorded',{exact:true}).waitFor();r=await run();assert.equal(r.status,'succeeded');assert.equal(r.effects.length,1);
 console.log('Verified 10-node branching workflow, five recorded primary attempts, five distinct reserve completions, one human approval and one simulated result. No live connector.');
}finally{await browser?.close();if(server.exitCode===null){server.kill();await once(server,'exit');}}
