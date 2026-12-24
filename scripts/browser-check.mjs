import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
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
  const capture=async name=>{
    if(readonly && process.env.RF_SHOTS)await p.screenshot({path:process.env.RF_SHOTS+'/'+name+'.png'});
  };
  if(readonly){
    await p.waitForSelector('.rf-pair pre:text("npm run pair"),.rf-open-instance');
    if(await p.locator('.rf-pair').count()){
      assert.equal(process.env.RF_APPROVE_CHECK,'1','Set RF_APPROVE_CHECK=1 to pair this temporary Chrome session');
      const id=(await p.locator('.rf-pair pre').innerText()).match(/[a-f0-9]{16}/)[0];
      execFileSync(process.execPath,['--env-file-if-exists=.env','scripts/pair.mjs',id,'owner'],{stdio:'pipe'});
    }
  }
  await p.locator('.rf-open-instance').waitFor();
  if(!readonly){
    await p.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
    assert.equal(await p.locator('body').evaluate(e=>e.classList.contains('rf-dark')),true);
    await p.reload();
    await p.getByRole('button',{name:'Switch to light mode',exact:true}).waitFor();
    assert.equal(await p.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
    await p.getByRole('button',{name:'Switch to light mode',exact:true}).click();
    assert.equal(await p.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(243, 240, 233)');
  }
  await p.waitForFunction(()=>!document.querySelector('.rf-launch-status').textContent.includes('Checking'));
  await capture('launcher');
  await p.locator('.rf-open-instance').click();
  if(!readonly){
    const before=await p.evaluate(async()=>{const x=await (await fetch('/api/dag')).json();return {graph:x.graph,version:x.version,runs:x.runs.length}});
    await p.locator('.rf-copilot summary').click();
    await p.getByLabel('Describe a workflow').fill('send an email and post to Slack');
    await button('Preview workflow').click();
    assert.match(await p.locator('.rf-copilot').innerText(),/Required before saving: gmail destination and content; slack destination and content/);
    await button('Apply draft').click();
    assert.equal(await button('▶ Run saved graph').isDisabled(),true);
    assert.equal(await button('Save workflow').isEnabled(),true);
    const after=await p.evaluate(async()=>{const x=await (await fetch('/api/dag')).json();return {graph:x.graph,version:x.version,runs:x.runs.length}});
    assert.deepEqual(after,before);
    await p.reload();
  }
  await p.getByRole('heading',{name:'Workflow editor',exact:true}).waitFor();
  if(!readonly){
    await button('Support routing').click();
    assert.equal(await p.locator('.dag-node [data-service-logo=gmail]').count(),1);
    assert.equal(await p.locator('.dag-node [data-service-logo=slack]').count(),1);
    assert.equal(await p.locator('.dag-node.dag-gmail .dag-node-text strong').innerText(),'Gmail');
    assert.equal(await p.locator('.dag-node.dag-slack .dag-node-text strong').innerText(),'Slack');
    assert.ok(await p.locator('.dag-node.dag-gmail .dag-brand-icon').evaluate(e=>parseFloat(getComputedStyle(e).width)>=48));
    assert.equal(await p.locator('.dag-picker-mark [data-service-logo=gmail]').count(),1);
    await p.locator('.dag-node.dag-gmail').click();
    assert.equal(await p.locator('.dag-inspector-brand [data-service-logo=gmail]').count(),1);
    await p.getByLabel('Node type',{exact:true}).selectOption('sheets');
    await button('＋ Add node').click();
    assert.equal(await p.locator('.dag-node [data-service-logo=sheets]').count(),1);
    const free=await p.locator('.dag-node').evaluateAll(nodes=>{
      const positions=nodes.map(n=>[parseFloat(n.style.left),parseFloat(n.style.top)]);
      return positions.every(([x,y],i)=>positions.every(([a,b],j)=>i===j||x+142<=a||a+142<=x||y+72<=b||b+72<=y));
    });
    assert.equal(free,true);
    await p.getByRole('button',{name:'Fit view',exact:true}).click();
    if(process.env.RF_PREMIUM_DESIGN_SHOT){
      await p.evaluate(()=>window.scrollTo(0,0));
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.screenshot({path:process.env.RF_PREMIUM_DESIGN_SHOT});
      await p.emulateMedia({reducedMotion:'reduce'});
    }
    assert.equal(await button('▶ Run saved graph').isDisabled(),true);
    await p.reload();
  }
  await button('Agent team').click();
  const cards=p.locator('.dag-in-canvas-deps .dag-dependency-card');
  await cards.first().waitFor();
  const pulse=p.locator('.dag-flow-preview').first();
  const moving=()=>pulse.evaluate(el=>el.getAnimations().some(a=>a.effect.getTiming().iterations===Infinity));
  assert.equal(await moving(),false);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.waitForFunction(()=>document.querySelector('.dag-flow-preview')?.getAnimations().some(a=>a.playState==='running'));
  assert.equal(await moving(),true);
  assert.equal(await button('Preview flow').getAttribute('aria-pressed'),'true');
  assert.match(await p.locator('.dag-motion-label').innerText(),/not execution/);
  await p.evaluate(()=>{window.__wireBefore=document.querySelector('.dag-flow-preview');window.__wireGeometry=window.__wireBefore.getAttribute('d');});
  await p.locator('.dag-node').first().press('ArrowRight');
  assert.equal(await p.evaluate(()=>window.__wireBefore.isConnected&&document.querySelector('.dag-flow-preview')===window.__wireBefore),true);
  assert.notEqual(await p.evaluate(()=>window.__wireBefore.getAttribute('d')),await p.evaluate(()=>window.__wireGeometry));
  await button('Pause motion').click();
  assert.equal(await pulse.count(),0);
  await button('Play motion').click();
  await p.emulateMedia({reducedMotion:'reduce'});
  await button('Focus canvas').click();
  assert.equal(await button('Exit focus').getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('.dag-edit-controls').isVisible(),false);
  assert.ok(await p.locator('.dag-board').isVisible());
  await button('Exit focus').click();
  assert.equal(await p.locator('.dag-edit-controls').isVisible(),true);
  const nodes=await p.locator('.dag-node:visible').count();
  assert.ok(nodes>4);
  await capture('mission');
  const positions=()=>cards.evaluateAll(items=>items.map(e=>[e.style.left,e.style.top]));
  const wires=()=>p.locator('.dag-in-canvas-deps path').evaluateAll(items=>items.map(e=>e.getAttribute('d')));
  assert.equal(await cards.count(),4);
  for(let i=0;i<4;i++){
    const current=cards.nth(i);
    await current.scrollIntoViewIfNeeded();
    const before=await positions(),paths=await wires();
    const {x,y,width,height}=await current.boundingBox();
    await p.mouse.move(x+width/2,y+height/2);await p.mouse.down();
    await p.mouse.move(x+width/2+8,y+height/2+28,{steps:5});await p.mouse.up();
    const after=await positions();
    assert.notDeepEqual(after[i],before[i]);
    assert.notDeepEqual(await wires(),paths);
    for(let j=0;j<4;j++)if(j!==i)assert.deepEqual(after[j],before[j]);
    assert.equal(await p.locator('.dag-node:visible').count(),nodes);
    assert.equal(await p.locator('.dag-in-canvas-deps .dag-dependency-card:visible').count(),4);
    await current.press('ArrowUp');
    assert.notDeepEqual((await positions())[i],after[i]);
  }
  if(!readonly){
    const original=await p.locator('.dag-flow-preview').count();
    await p.getByLabel('Search node types').fill('transform');
    assert.equal(await p.getByLabel('Node type',{exact:true}).locator('option').count(),1);
    await button('＋ Add node').click();
    await p.getByLabel('Search node types').fill('');
    await button('＋ Connect node').click();
    assert.equal(await p.locator('.dag-flow-preview').count(),original+1);
    assert.equal(await button('▶ Run saved graph').isDisabled(),true);
  }
  await p.reload();
  await button('Agent team').waitFor();
  if(!readonly){
    await p.waitForFunction(async()=> (await (await fetch('/api/dag')).json()).workers.length===2);
    await p.reload();
    await button('Agent team').click();
    assert.equal(await p.getByLabel('Model provider').inputValue(),'deterministic-test');
    await p.getByLabel('Run memory',{exact:true}).selectOption('1');
    await p.getByLabel('Evidence tool',{exact:true}).selectOption('upstream');
    await button('Save workflow').click();
    await button('▶ Run saved graph').click();
    await button('Approve human step').waitFor();
    const snapshot=async()=> (await (await p.request.get(url+'/api/dag')).json()).runs[0];
    const r=await snapshot();
    const search=p.getByLabel('Search executions',{exact:true});
    const filter=p.getByLabel('Filter executions',{exact:true});
    await search.fill('#'+r.id.toUpperCase());
    await filter.selectOption('failover');
    const selected=p.locator('.dag-workspace .run[aria-pressed=true]');
    await selected.waitFor();
    await filter.selectOption('failed');
    assert.equal(await selected.count(),0);
    assert.equal(await button('Approve human step').isVisible(),true);
    await filter.selectOption('review');
    await selected.waitFor();
    assert.equal(await button('Execution status').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('.dag-flow-preview').count(),0);
    assert.ok(await p.locator('.dag-edge.edge-waiting').count()>0);
    await button('Preview flow').click();
    assert.ok(await p.locator('.dag-flow-preview').count()>0);
    assert.match(await p.locator('.dag-motion-label').innerText(),/not execution/);
    await button('Execution status').click();
    assert.equal(await p.locator('.dag-flow-preview').count(),0);
    assert.equal((await snapshot()).effects.length,0);
    assert.equal(r.events.filter(e=>e.kind==='failover').length,5);
    assert.equal(r.steps.agent4.agent.completedBy,'Captain America');
    // A reserve worker must never replace the configured primary's picture or title.
    for(const [i,primary,reserve] of [[0,'Wanda','Doctor Strange'],[1,'Stark','Shuri'],[2,'Vision','Black Panther'],[3,'Banner','Spider-Man'],[4,'Thor','Captain America']]){
      const card=p.locator('.dag-node[data-node-id="agent'+i+'"]');
      assert.equal(await card.locator('.dag-icon').getAttribute('data-agent-identity'),primary);
      assert.equal(await card.locator('.dag-node-text strong').innerText(),primary);
      assert.equal(await card.locator('.dag-node-text small').innerText(),'Reserve: '+reserve);
      assert.equal(r.steps['agent'+i].agent.completedBy,reserve);
    }
    assert.match(await p.locator('.dag-node[data-node-id="start"] .dag-node-text small').innerText(),/Wanda/);
    assert.match(await p.locator('.dag-node[data-node-id="ticket"] .dag-node-text small').innerText(),/Iron Man/);
    assert.equal(r.effects.length,0);
    if(process.env.RF_WORKSHOP_APPROVAL_SHOT){
      await p.getByRole('button',{name:'Approve human step',exact:true}).scrollIntoViewIfNeeded();
      await p.screenshot({path:process.env.RF_WORKSHOP_APPROVAL_SHOT});
    }
    assert.match(await p.locator('article').innerText(),/deterministic-test/);
    p.once('dialog',d=>d.accept()); await button('Approve human step').click();
    await p.getByText('succeeded · 1 simulated effects recorded',{exact:true}).waitFor();
    assert.equal((await snapshot()).effects.length,1);
    assert.equal(await selected.count(),0);
    assert.equal(await search.inputValue(),'#'+r.id.toUpperCase());
    await button('Clear filters').click();
    await selected.waitFor();
  }
  const views=await p.locator('nav button').evaluateAll(els=>els.map(e=>e.dataset.view));
  assert.equal(views.length,16);
  for(const v of views){
    await view(v);
    if(v==='home'){await p.locator('.rf-open-instance').click();continue}
    if(['ops','admin','connections','settings'].includes(v)){
      await p.locator('.rf-platform > [role=status]').filter({hasText:/Updated/}).waitFor();
      if(v==='connections')await p.locator('.oauth-card').last().waitFor();
      if(v==='settings'){
        await button('Compare with draft').click();
        await p.getByText('No records in this view.',{exact:true}).first().waitFor();
        if(!readonly){
          await button('Preview cleanup').click();
          await p.getByText(/^0 eligible runs/).waitFor();
        }
      }
      await capture(v);
    }
    await p.waitForFunction(()=>document.querySelector('article').innerText.length>30);
    if(v==='mail'){
      await p.getByRole('heading',{name:'Inbox intelligence · first milestone'}).waitFor();
      if(!readonly){
        await button('Run six scenarios').click();
        await p.getByText(/Six synthetic scenarios processed/).waitFor();
        assert.equal(await p.locator('.mi-case').count(),7);
        await p.getByLabel('Filter queue').selectOption('Finance');
        await p.locator('.mi-case').filter({hasText:'billing'}).first().click();
        await p.getByText(/I’m sorry this has been frustrating/).first().waitFor();
        if(process.env.RF_MAIL_SHOT)await p.locator('.rf-inbox').screenshot({path:process.env.RF_MAIL_SHOT});
        await button('Approve simulation').click();
        await p.getByText(/mail-v1 · simulated/i).waitFor();
        await button('Verify audit').click();await p.getByText(/Chain verified/).waitFor();
        await button('Analyze supplied thread').click();
        await p.getByText('90/100',{exact:true}).waitFor();
        await p.getByText('Local triage queue',{exact:true}).waitFor();
        await button('Analyze supplied thread').click();
        await p.getByText(/Duplicate event: existing decision reused/).waitFor();
        await button('Run 100 synthetic cases').click();
        await p.getByText('Synthetic cases',{exact:true}).waitFor();
        assert.equal(await p.locator('table').filter({hasText:'fixture-new-'}).locator('tbody tr').count(),100);
      }

      await p.locator('.oauth-card').first().waitFor();
      assert.equal(await p.locator('.oauth-card:visible').count(),3);
      const cards=await p.locator('.oauth-card strong').allTextContents();
      assert.deepEqual(cards.sort(),['Gmail','Google Sheets','Slack']);
      await button('Refresh status').click();
      await p.locator('.oauth-card').last().waitFor();
      if(!readonly)assert.equal(await p.locator('.oauth-card button:disabled').count(),3);
    }
    if(v==='agentbuilder'){
      await p.getByRole('heading',{name:'Agent Builder',exact:true}).waitFor();
      const deck=p.locator('.agent-showcase-deck');
      assert.equal(await deck.locator('.agent-deck-card').count(),4);
      await deck.click();assert.equal(await deck.getAttribute('aria-expanded'),'true');
      await deck.click();assert.equal(await deck.getAttribute('aria-expanded'),'false');

      if(!readonly){
        await p.getByPlaceholder('Agent name').fill('Synthetic support analyst');
        await p.locator('.agent-builder select').nth(1).selectOption('deterministic-test');
        await p.getByPlaceholder('Ask a test question').fill('What happened?');
        await p.getByPlaceholder('Synthetic evidence only, no private records or secrets').fill('A synthetic timeout occurred.');
        await button('Test agent').click();
        await p.getByText(/DETERMINISTIC TEST/).waitFor();
        await button('Save agent draft').click();
        await p.getByText(/Draft r1 · Not published/).waitFor();
        await button('Publish saved revision').click();
        await p.getByText(/Draft r1 · Published r1/).waitFor();
        await p.getByPlaceholder('Instructions, role and limits').fill('Revised synthetic instructions: cite the evidence.');
        await button('Save agent draft').click();
        await p.getByText(/Draft r2 · Published r1/).waitFor();
        await button('Evaluate RSI candidate').click();
        await p.getByText(/RSI synthetic checks: baseline/).waitFor();
        assert.equal(await button('Promote evaluated candidate').isDisabled(),true);
        await button('Publish saved revision').click();
        await p.getByText(/Draft r2 · Published r2/).waitFor();

      }
      await capture('agentbuilder');
    }
    if(v!=='agents') continue;
    await p.locator('#handoff-full').waitFor();
    assert.equal(await p.locator('.character-portrait svg:visible').count(),11);
    assert.equal(await p.locator('.standby-slot:visible').count(),5);
    assert.equal(await p.locator('.handoff-stage').evaluate(e=>getComputedStyle(e).backgroundImage),'none');
    assert.equal(await p.locator('.handoff-stage').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(246, 243, 235)');
    if(!readonly && process.env.RF_WORKSHOP_ROSTER_SHOT){
      await p.locator('.character-mission').scrollIntoViewIfNeeded();
      await p.screenshot({path:process.env.RF_WORKSHOP_ROSTER_SHOT});
    }
    await capture("agents");
    if(!readonly){
      await p.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
      assert.equal(await p.locator('.handoff-stage').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
      assert.equal(await p.locator('.handoff-stage').evaluate(e=>getComputedStyle(e).backgroundImage),'none');
      assert.equal(await p.locator('.character-portrait svg:visible').count(),11);
      if(process.env.RF_WORKSHOP_DARK_SHOT){
        await p.locator('.character-mission').scrollIntoViewIfNeeded();
        await p.screenshot({path:process.env.RF_WORKSHOP_DARK_SHOT});
      }
      await p.getByRole('button',{name:'Switch to light mode',exact:true}).click();
      await p.locator('#handoff-full').click();
      await p.getByText('11 / 11 COMPLETE',{exact:true}).waitFor();
      await p.locator('#handoff-reset').click();
      assert.match(await p.locator('article').innerText(),/reserve worker/);
    }
  }
  await view('builder');
  if(!readonly){
    await button('Agent team').click();
    await p.getByLabel('Published agent revision').selectOption({label:'Synthetic support analyst · r1'});
    assert.equal(await p.getByLabel('Agent instructions').isDisabled(),true);
    await button('Save workflow').click();
    const dag=await (await p.request.get(url+'/api/dag')).json();
    const pinned=dag.graph.nodes.find(n=>n.agentRelease);
    assert.equal(pinned.agentRelease.revision,1);
    assert.match(pinned.task,/Summarize the evidence/);
    await button('▶ Run saved graph').click();
    await button('Approve human step').waitFor();
    const run=(await (await p.request.get(url+'/api/dag')).json()).runs[0];
    assert.equal(run.graph.nodes.find(n=>n.agentRelease).agentRelease.revision,1);
  }
  await p.locator('.command-management > summary').click();
  await p.getByText(/^OAuth connections ·/).click();
  await p.locator('.oauth-card').last().waitFor();
  assert.equal(await p.locator('.oauth-card:visible').count(),3);
  await p.setViewportSize({width:390,height:844});
  await view('ops');
  await p.locator('.rf-platform > [role=status]').filter({hasText:/Updated/}).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await capture('mobile');
  if(readonly)await p.evaluate(()=>fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}));
  assert.deepEqual(errors,[]);
  console.log('Both OAuth panels, 16 views, four independent drags, 11 visible portraits and 5 standby slots verified.',readonly?'Read-only check.':'Agent Builder draft/test/publish, test-provider pipeline, five failovers, approval and animation verified.');
}finally{
  await browser?.close();
  if(server?.exitCode===null){ server.kill(); await once(server,'exit'); }
}
