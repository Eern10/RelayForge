import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixtures} from '../src/inbox-fixtures.mjs';
test('inbox API: fixture benchmark, durable decisions, replay, and no Gmail permission',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'relay-inbox-'));let server,url;
 async function start(){server=spawn(process.execPath,['src/server.mjs'],{env:{HOME:dir,PATH:process.env.PATH,PORT:'0',RELAY_FIXTURE:'1',RELAY_WORKERS:'0',RELAY_DB:join(dir,'test.sqlite')}});const [line]=await once(server.stdout,'data');url=line.toString().trim().split(' ').at(-1);}
 async function stop(){if(server?.exitCode===null){server.kill();await once(server,'exit');}}
 t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true});});await start();
 async function req(path,data,status=200){const res=await fetch(url+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const value=await res.json();assert.equal(res.status,status,value.error);return value;}
 const batch=await req('/api/inbox-triage/benchmark',{});assert.equal(batch.passed,100);assert.equal(batch.synthetic,true);
 const first=await req('/api/inbox-triage/analyze',{thread:fixtures[0].thread});assert.equal(first.result.priority,90);
 const second=await req('/api/inbox-triage/analyze',{thread:fixtures[0].thread});assert.equal(second.duplicate,true);
 assert.equal((await req('/api/inbox-triage/analyze',{thread:fixtures[20].thread})).result.status,'quarantined');
 assert.equal((await req('/api/inbox-triage')).results.length,2);
 await stop();await start();assert.equal((await req('/api/inbox-triage')).results.length,2);
 assert.equal((await req('/api/inbox-triage')).liveInbox,false);
 assert.equal((await req('/api/connections')).services.find(s=>s.provider==='gmail').status,'unavailable');
});
