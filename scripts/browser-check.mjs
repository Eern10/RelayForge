import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';

const readonly = process.argv.includes('--read-only');
let server, browser;
try {
  let url='http://127.0.0.1:4173';
  if (!readonly) {
    server=spawn(process.execPath,['scripts/isolated-centre.mjs'],{stdio:['ignore','pipe','inherit']});
    const lines=createInterface({input:server.stdout});
    for await(const line of lines) {
      if(line.startsWith('RelayForge Studio: ')){ url=line.split(' ').at(-1);break; }
    }
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    assert.notEqual(url,'http://127.0.0.1:4173');
  }
  browser=await chromium.launch({channel:'chrome'});
  const p=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});
  p.setDefaultTimeout(18000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/'))errors.push(r.status()+' '+r.url())});
  await p.goto(url);
  const button=name=>p.getByRole('button',{name,exact:true});
  const view=v=>p.locator('[data-view="'+v+'"]').click();
  await button('Agent team').waitFor();
  if(!readonly){
    await p.waitForFunction(async()=> (await (await fetch('/api/dag')).json()).workers.length===2);
    await p.reload();
    await button('Agent team').click();
    assert.equal(await p.getByLabel('Model provider').inputValue(),'deterministic-test');
    await p.getByLabel('Run memory',{exact:true}).selectOption('1');
    await p.getByLabel('Evidence tool').selectOption('upstream');
    await button('Save workflow').click();
    await button('▶ Run saved graph').click();
    await button('Approve simulated effect').waitFor();
    const snapshot=async()=> (await (await p.request.get(url+'/api/dag')).json()).runs[0];
    const r=await snapshot();
    assert.equal(r.events.filter(e=>e.kind==='failover').length,5);
    assert.equal(r.steps.agent4.agent.completedBy,'Captain America');
    assert.equal(r.effects.length,0);
    assert.match(await p.locator('article').innerText(),/deterministic-test/);
    await button('Approve simulated effect').click();
    await p.getByText('succeeded · 1 simulated effects recorded',{exact:true}).waitFor();
    assert.equal((await snapshot()).effects.length,1);
  }
  const views=await p.locator('nav button').evaluateAll(els=>els.map(e=>e.dataset.view));
  assert.equal(views.length,10);
  for(const v of views){
    await view(v);
    await p.waitForFunction(()=>document.querySelector('article').innerText.length>30);
    if(v==='mail'){
      await p.locator('.oauth-card').first().waitFor();
      assert.equal(await p.locator('.oauth-card:visible').count(),3);
      const cards=await p.locator('.oauth-card strong').allTextContents();
      assert.deepEqual(cards.sort(),['Gmail','Google Sheets','Slack']);
      await button('Refresh status').click();
      await p.locator('.oauth-card').last().waitFor();
      if(!readonly)assert.equal(await p.locator('.oauth-card button:disabled').count(),3);
    }
    if(v!=='agents') continue;
    await p.locator('#handoff-full').waitFor();
    assert.equal(await p.locator('.character-portrait svg:visible').count(),11);
    assert.equal(await p.locator('.standby-slot:visible').count(),5);
    if(!readonly){
      await p.locator('#handoff-full').click();
      await p.getByText('11 / 11 COMPLETE',{exact:true}).waitFor();
      await p.locator('#handoff-reset').click();
      assert.match(await p.locator('article').innerText(),/reserve worker/);
    }
  }
  await view('builder');
  await p.locator('.command-management > summary').click();
  await p.getByText(/^OAuth connections ·/).click();
  await p.locator('.oauth-card').last().waitFor();
  assert.equal(await p.locator('.oauth-card:visible').count(),3);
  assert.deepEqual(errors,[]);
  console.log('Both OAuth panels, 10 views, 11 visible portraits and 5 standby slots verified.',readonly?'Read-only check.':'Test-provider pipeline, five failovers, approval and animation verified.');
}finally{
  await browser?.close();
  if(server?.exitCode===null){ server.kill(); await once(server,'exit'); }
}
