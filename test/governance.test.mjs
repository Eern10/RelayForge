import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/database.mjs';
import {governance,install} from '../src/governance.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

async function workspace(t,name){
  const dir=mkdtempSync(join(tmpdir(),'rf-managed-'));
  const env={HOME:dir,PATH:process.env.PATH,RELAY_DB:join(dir,'workspace.sqlite'),RELAY_WORKSPACE:name,PORT:'0',RELAY_WORKERS:'0'};
  const child=spawn(process.execPath,['src/server.mjs'],{env,stdio:['ignore','pipe','inherit']});
  const db=await database(env);
  t.after(async()=>{
    if(child.exitCode===null){child.kill();await once(child,'exit')}
    db.db.close();rmSync(dir,{recursive:true,force:true});
  });
  const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(12000)});
  const origin=line.toString().trim().split(' ').at(-1);
  const auth=governance(db,name);
  async function call(path,cookie='',data,expected=200,headers={}){
    const r=await fetch(origin+path,{headers:{cookie,'Content-Type':'application/json',Origin:origin,...headers},
      method:data?'POST':'GET',body:JSON.stringify(data)});
    assert.equal(r.status,expected,path);
    return r;
  }
  async function pair(member){
    const r=await call('/api/pair','',{});
    const {id}=await r.json();
    const header=r.headers.get('set-cookie');
    assert.match(header,/HttpOnly; SameSite=Strict/);
    await auth.approve(id,member);
    await assert.rejects(auth.approve(id,'owner'),/expired/);
    return header.split(';')[0];
  }
  return {pair,call,db:db.db};
}
test('workspace sessions fence anonymous, cross-instance, stale, elevated and cross-origin requests',async t=>{
  const a=await workspace(t,'alpha'),b=await workspace(t,'beta');
  await a.call('/api/dag','',undefined,401);
  await a.call('/api/health','',undefined,401);
  await a.call('/hooks/admissions','',{},403);
  const owner=await a.pair('owner');
  await b.call('/api/dag',owner,undefined,401);
  await a.call('/api/state',owner,undefined,403,{'x-relay-workspace':'beta'});
  const path='/api/admin/member';
  await a.call(path,owner,{name:'eve',role:'owner'},400);
  await a.call(path,owner,{name:'eve',role:'viewer'},403,{Origin:'http://example.org'});
  await a.call(path,owner,{name:'eve',role:'viewer'},403,{Origin:''});
  await a.call(path,owner,{name:'eve',role:'viewer'});
  const viewer=await a.pair('eve');
  await a.call('/api/dag',viewer);
  await a.call('/api/mail/summary',viewer,{},403);
  await a.call('/api/mail/demo',viewer,{},403);
  await a.call('/api/connections',viewer,undefined,403);
  await a.call('/api/dag/graph',viewer,{},403);
  await a.call(path,viewer,{name:'eve',role:'editor'},403);
  await a.call(path,owner,{name:'eve',role:'editor'});
  await a.call('/api/dag',viewer,undefined,401);
  const editor=await a.pair('eve');
  const {graph,version}=await (await a.call('/api/dag',editor)).json();
  graph.nodes[0].label='Alpha draft';
  await a.call('/api/dag/graph',editor,{graph,base:version});
  const other=await b.pair('owner');
  assert.notEqual((await (await b.call('/api/dag',other)).json()).graph.nodes[0].label,'Alpha draft');
  for(const url of ['/api/dag/publish','/api/connections/manage','/api/dag/run/abc/decide','/api/promote','/api/improvement/promote'])
    await a.call(url,editor,{},403);
  const admin=await (await a.call('/api/admin',owner)).json();
  assert.ok(admin.events.some(e=>e.actor==='eve'&&e.action==='workflow.draft'));
  assert.doesNotMatch(JSON.stringify(admin),/Alpha draft|secret|cookie/);
  await a.call('/api/logout',editor,{});
  await a.call('/api/state',editor,undefined,401);
  a.db.exec('UPDATE rf_sessions SET expires=0');
  await a.call('/api/dag',owner,undefined,401);
});
test('unsupported migration and workspace mismatch fail without modifying existing records',async t=>{
  const d=await database({RELAY_DB:':memory:'});t.after(()=>d.db.close());
  await install(d,{RELAY_WORKSPACE:'first'});
  await assert.rejects(install(d,{RELAY_WORKSPACE:'other'}),/mismatch/);
  d.db.exec('UPDATE rf_space SET version=55');
  await assert.rejects(install(d),/Unsupported/);
  assert.equal(d.db.prepare('SELECT version FROM rf_space').get().version,55);
});
