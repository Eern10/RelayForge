import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
execFileSync(process.execPath,['build.mjs'],{cwd:'community'});
const {default:worker}=await import('../community/dist/server/index.js');
const origin='https://relayforge-flow-lab.ornatedingo32.chatgpt.site';
function fixture(){
  const db=new DatabaseSync(':memory:');
  const env={RELAY_CLOUD_KEY:randomBytes(32).toString('hex'),GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',
    SLACK_CLIENT_ID:'test',SLACK_CLIENT_SECRET:'test',DB:{prepare(q){const st=db.prepare(q);let args=[];
      return {bind(...v){args=v;return this},run:()=>st.run(...args),first:()=>st.get(...args)}}}};
  return (path,body,user='',host=origin)=>{
    const data=JSON.stringify(body);
    const headers={'oai-authenticated-user-id':user,Origin:host,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(data||''))};
    return worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers,body:data}),env);
  };
}
const input={priority:'urgent',timeout:true,top:'Escalate',bottom:'Queue',match:'urgent'};
test('anonymous execution, integrity, CSRF and provider restrictions',async()=>{
  const call=fixture();
  assert.equal((await call('/api/run',input,'','https://example.org')).status,403);
  assert.equal((await call('/api/run',{...input,action:{type:'gmail'}})).status,401);
  const {ticket,run}=await (await call('/api/run',input)).json();
  assert.equal(run.steps.lookup.attempts,2);
  assert.equal((await call('/api/decision',{ticket:'x'+ticket,approve:true})).status,400);
  const result=await (await call('/api/decision',{ticket,approve:true})).json();
  assert.equal(result.run.status,'succeeded');
});
for(const [type,target] of [['gmail','a@example.org'],['slack','C12345678'],['sheets','12345678901234']]){
  test(type+' OAuth, review, user isolation and one-time write',async t=>{
    const call=fixture();
    const {url}=await (await call('/api/connect',{provider:type},'a')).json();
    const u=new URL(url);
    let sent=0;
    t.mock.method(globalThis,'fetch',async (endpoint,opts)=>{
      if(endpoint.includes('token')||endpoint.includes('oauth.v2.access'))
        return Response.json({access_token:'dummy',scope:u.searchParams.get('scope')});
      sent++;
      assert.equal(opts.headers.Authorization,'Bearer dummy');
      const data=JSON.parse(opts.body);
      if(type==='gmail')assert.match(Buffer.from(data.raw,'base64url').toString(),/To: a@example.org/);
      if(type==='slack')assert.equal(data.text,'Escalate');
      if(type==='sheets')assert.deepEqual(data.values,[['urgent','Escalate']]);
      return Response.json({ts:'test',id:'test',updates:{updatedRange:'A1:B1'}});
    });
    const cb='/oauth/callback?code=test&state='+u.searchParams.get('state');
    assert.equal((await call(cb,undefined,'a')).status,303);
    assert.equal((await call(cb,undefined,'a')).status,403);
    const action={type,target,subject:'Test',text:'{{route}}',range:'Sheet1!A:B'};
    for(const approve of [false,true]){
      const {ticket}=await (await call('/api/run',{...input,action},'a')).json();
      assert.ok(ticket);
      const decision={ticket,approve};
      assert.equal((await call('/api/decision',decision,'b')).status,409);
      const result=await (await call('/api/decision',decision,'a')).json();
      assert.equal(result.delivery,approve?'succeeded':'none');
      assert.equal((await call('/api/decision',decision,'a')).status,409);
      assert.equal(sent,Number(approve));
    }
  });
}
