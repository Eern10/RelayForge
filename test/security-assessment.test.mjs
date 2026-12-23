import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomBytes} from 'node:crypto';
import http from 'node:http';
const root=process.cwd(), {database}=await import(pathToFileURL(join(root,'src/database.mjs'))),
      {governance}=await import(pathToFileURL(join(root,'src/governance.mjs')));
const dir=mkdtempSync(join(tmpdir(),'rf-authorized-security-'));
const env={PATH:process.env.PATH,HOME:dir,RELAY_DB:join(dir,'audit.sqlite'),RELAY_WORKSPACE:'security-audit',PORT:'0',RELAY_WORKERS:'0',RELAY_MAX_ACTIVE:'1',RELAY_WEBHOOK_TOKEN:randomBytes(32).toString('hex')};
let child,db,results=[];
function result(name,actual,expected){const pass=actual===expected;results.push({name,pass,expected,observed:actual});console.log((pass?'PASS':'FINDING')+' '+name+' expected='+expected+' observed='+actual);}
try{
 child=spawn(process.execPath,['src/server.mjs'],{cwd:root,env,stdio:['ignore','pipe','inherit']});
 const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(10000)});
 const origin=line.toString().trim().split(' ').at(-1);
 if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||origin.endsWith(':4173'))throw Error('Not disposable');
 db=await database(env);
 const auth=governance(db,'security-audit');
 const req=async(path,{method='GET',cookie='',data,headers={}}={})=>{
  const res=await fetch(origin+path,{method,headers:{...((method==='POST')?{'Content-Type':'application/json',Origin:origin}:{}),cookie,...headers},...(data!==undefined?{body:typeof data==='string'?data:JSON.stringify(data)}:{})});
  return res;
 };
 const pair=async name=>{const p=await req('/api/pair',{method:'POST',data:{}});if(p.status!==200)throw Error('Pair fixture failed');const {id}=await p.json();await auth.approve(id,name);return p.headers.get('set-cookie').split(';')[0]};
 for(const path of ['/api/state','/api/dag','/api/admin','/api/connections','/api/ledger','/api/health','/api/monitor'])
  result('Anonymous '+path,(await req(path)).status,401);
 result('Forged session',(await req('/api/dag',{cookie:'rf_bad='+randomBytes(32).toString('hex')})).status,401);
 result('Unauthorized webhook',(await req('/hooks/admissions',{method:'POST',data:{priority:'urgent'}})).status,401);
 result('Cross-origin pairing',(await req('/api/pair',{method:'POST',data:{},headers:{Origin:'https://outside.invalid'}})).status,403);
 // One deliberately malformed pairing request, no session approval.
 result('Malformed pairing JSON',(await req('/api/pair',{method:'POST',data:'{'})).status,400);
 const owner=await pair('owner');
 await auth.change('reviewer','viewer','owner'); await auth.change('builder','editor','owner');
 const viewer=await pair('reviewer'), editor=await pair('builder');
 for(const path of ['/api/admin','/api/connections','/api/ledger'])result('Viewer denied '+path,(await req(path,{cookie:viewer})).status,403);
 for(const path of ['/api/admin/member','/api/dag/graph','/api/dag/run','/api/connections/start','/api/promote'])result('Viewer write denied '+path,(await req(path,{method:'POST',cookie:viewer,data:{}})).status,403);
 for(const path of ['/api/dag/publish','/api/connections/manage','/api/improvement/promote','/api/dag/run/123/decide'])result('Editor privileged action denied '+path,(await req(path,{method:'POST',cookie:editor,data:{}})).status,403);
 result('Forged workspace scope',(await req('/api/state',{cookie:owner,headers:{'X-Relay-Workspace':'another-workspace'}})).status,403);
 result('Authenticated cross-origin mutation',(await req('/api/dag/graph',{method:'POST',cookie:owner,data:{},headers:{Origin:'https://outside.invalid'}})).status,403);
 const badHost=await new Promise((resolve,reject)=>{const q=http.get(origin+'/api/state',{headers:{Host:'wrong.invalid',cookie:owner}},r=>{r.resume();resolve(r.statusCode)});q.on('error',reject)});
 result('Invalid Host header',badHost,403);
 result('Oversized declared JSON',(await req('/api/dag/graph',{method:'POST',cookie:owner,data:{value:'x'.repeat(65536)}})).status,413);
 result('Invalid JSON shape',(await req('/api/dag/graph',{method:'POST',cookie:owner,data:'[]'})).status,400);
 // One test run and one bounded additional request. This is not a load/DoS test.
 const started=await req('/api/dag/run',{method:'POST',cookie:editor,data:{priority:'urgent',timeout:false}});
 result('Authorized synthetic DAG admission',started.status,201);
 result('DAG capacity gate',(await req('/api/dag/run',{method:'POST',cookie:editor,data:{priority:'urgent',timeout:false}})).status,429);
 result('Legacy studio shares capacity gate',(await req('/api/run',{method:'POST',cookie:editor,data:{scenario:'normal'}})).status,429);
 const dag=await started.json();
 result('Cancel disposable DAG for reverse-direction test',(await req('/api/dag/run/'+dag.id+'/cancel',{method:'POST',cookie:owner,data:{confirm:true}})).status,200);
 result('Authorized synthetic legacy admission',(await req('/api/run',{method:'POST',cookie:editor,data:{scenario:'timeout'}})).status,201);
 result('Legacy capacity gate',(await req('/api/run',{method:'POST',cookie:editor,data:{scenario:'timeout'}})).status,429);
 result('DAG cannot bypass occupied legacy capacity',(await req('/api/dag/run',{method:'POST',cookie:editor,data:{priority:'urgent',timeout:false}})).status,429);
 await auth.change('builder','disabled','owner');
 result('Role revocation invalidates session',(await req('/api/dag',{cookie:editor})).status,401);
 result('Server health after probes',(await req('/livez')).status,200);
 console.log(JSON.stringify({total:results.length,pass:results.filter(x=>x.pass).length,findings:results.filter(x=>!x.pass)}));
 if(results.some(x=>!x.pass))process.exitCode=1;
}finally{
 if(child?.exitCode===null){child.kill();await once(child,'exit')}
 if(db)db.db.close();rmSync(dir,{recursive:true,force:true});
}
