// Record the actual workspace theme switch and visual roster playback in a disposable instance.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {setTimeout as hold} from 'node:timers/promises';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='.local/roster-video';mkdirSync(dir,{recursive:true,mode:0o700});
const server=spawn(process.execPath,['scripts/isolated-centre.mjs'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
 let url;for await(const line of createInterface({input:server.stdout})){if(line.startsWith('RelayForge Studio: ')){url=line.split(' ').at(-1);break;}}
 assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);assert.notEqual(url,'http://127.0.0.1:4173');
 browser=await chromium.launch({channel:'chrome'});const size={width:1440,height:1050};
 const page=await browser.newPage({viewport:size,recordVideo:{dir,size}});
 page.setDefaultTimeout(30000);
 await page.goto(url+'/#agents');
 const mission=page.locator('.character-mission');
 await mission.waitFor();
 await page.evaluate(()=>window.scrollTo(0,0));
 assert.equal(await page.locator('.character-portrait svg:visible').count(),11);
 assert.equal(await page.locator('.standby-slot:visible').count(),5);
 await hold(1600);
 await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
 assert.equal(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
 await hold(1700);
 await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
 await hold(900);
 await mission.scrollIntoViewIfNeeded();
 await page.locator('#handoff-full').click();
 await page.waitForFunction(()=>document.querySelector('#handoff-step')?.textContent!=='READY');
 await hold(900);
 await mission.screenshot({path:dir+'/agent-mission.png'});
 await page.getByText('11 / 11 COMPLETE',{exact:true}).waitFor();
 await hold(1800);
 const video=page.video();await page.close();await video.saveAs(dir+'/agent-roster.webm');
 console.log('Verified light/dark and all eleven illustrated handoffs; recorded.');
}finally{await browser?.close();if(server.exitCode===null){server.kill();await once(server,'exit');}}
