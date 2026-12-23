// Live app recording using a disposable test-only server. No private mailbox, secrets or external write.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {setTimeout as hold} from 'node:timers/promises';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='.local/portfolio-video';mkdirSync(dir,{recursive:true,mode:0o700});
const server=spawn(process.execPath,['scripts/isolated-centre.mjs'],{stdio:['ignore','pipe','inherit']});let browser;
try{
 let url;for await(const line of createInterface({input:server.stdout})){if(line.startsWith('RelayForge Studio: ')){url=line.split(' ').at(-1);break;}}
 assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);assert.notEqual(url,'http://127.0.0.1:4173');
 browser=await chromium.launch({channel:'chrome'}); const size={width:1440,height:900};const p=await browser.newPage({viewport:size,recordVideo:{dir,size}});p.setDefaultTimeout(15000);
 const button=name=>p.getByRole('button',{name,exact:true});
 await p.goto(url+'/#builder');await button('New workflow').click();await hold(600);
 for(const name of ['Transform data','Human approval','Record result']){await p.getByLabel('Search node types').fill(name);await button('Add & connect').click();await hold(900);}
 await button('Fit view').click();await button('Save workflow').click();await button('▶ Run saved graph').click();await button('Approve human step').waitFor();
 const snap=async()=> (await (await p.request.get(url+'/api/dag')).json()).runs[0];let run=await snap();assert.equal(run.status,'waiting_approval');assert.equal(run.effects.length,0);await p.screenshot({path:dir+'/workflow-preview.png'});await hold(2500);
 p.once('dialog',d=>d.accept());await button('Approve human step').click();await p.getByText('succeeded · 1 simulated effects recorded',{exact:true}).waitFor();run=await snap();assert.equal(run.status,'succeeded');assert.equal(run.effects.length,1);await hold(2400);
 await button('Executions').click();await hold(1700);const video=p.video();await p.close();await video.saveAs(dir+'/workflow-editor.webm');console.log('Verified live isolated local execution; video saved.');
}finally{await browser?.close();if(server.exitCode===null){server.kill();await once(server,'exit');}}
