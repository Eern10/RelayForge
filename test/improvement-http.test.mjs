import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('policy revision API rejects stale approval and persists approval and rollback across process restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'relay-policy-'));let server,url;
 async function start(){server=spawn(process.execPath,['src/server.mjs'],{env:{HOME:dir,PATH:process.env.PATH,PORT:'0',RELAY_FIXTURE:'1',RELAY_WORKERS:'0',RELAY_DB:join(dir,'test.sqlite')}});const [line]=await once(server.stdout,'data');url=line.toString().trim().split(' ').at(-1);}
 async function stop(){if(server?.exitCode===null){server.kill();await once(server,'exit');}}
 t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true});});await start();
 async function req(path,data,status=200){const res=await fetch(url+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const value=await res.json();assert.equal(res.status,status,value.error);return value;}
 await req('/api/promote',{approve:true});let state=await req('/api/improvement');assert.equal(state.active.id,'v2');const token=state.candidate.token;const rule=state.candidate.rule;await req('/api/improvement/promote',{approve:false,token},400);state=await req('/api/improvement/promote',{approve:true,token});assert.equal(state.active.id,'v3');await req('/api/improvement/promote',{approve:true,token},400);await req('/api/promote',{approve:true},400);
 const input={access:'service access denied',deadline:'request deadline exceeded',quota:'daily quota exceeded'}[rule];assert.notEqual((await req('/api/infer',{text:input})).code,'UNKNOWN');await stop();await start();state=await req('/api/improvement');assert.equal(state.active.id,'v3');assert.equal(state.audit.length,2);await req('/api/improvement/rollback',{target:'v2',approve:true});assert.equal((await req('/api/state')).policy,'v2');assert.equal((await req('/api/infer',{text:input})).code,'UNKNOWN');
});
