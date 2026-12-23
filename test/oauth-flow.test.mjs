import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {database} from '../src/database.mjs';
import {providers,config,vault,exchange} from '../src/providers.mjs';
import {beginOAuth,connectionStatus} from '../src/oauth.mjs';
import {decideWrite} from '../src/outbox.mjs';

const fixture=()=>({
  RELAY_VAULT_KEY:randomBytes(32).toString('hex'),
  GOOGLE_CLIENT_ID:'test-google',GOOGLE_CLIENT_SECRET:'test-secret',
  SLACK_CLIENT_ID:'test-slack',SLACK_OAUTH_MODE:'desktop'
});

test('Slack desktop and HTTPS bot grants stay separate, no desktop client secret on refresh',async()=>{
  const env=fixture();
  const cfg=config('slack',env);
  assert.equal(cfg.redirect_uri,'http://localhost:4175/oauth/callback');
  assert.throws(()=>config('slack',{...env,SLACK_REDIRECT_URI:'http://other.invalid/oauth/callback'}));
  assert.throws(()=>config('slack',{...env,SLACK_OAUTH_MODE:'bot',SLACK_CLIENT_SECRET:'fixture'}));
  await assert.rejects(exchange(cfg,{grant_type:'authorization_code'},async()=>Response.json({
    ok:true,scope:'chat:write',token_type:'bot',access_token:'wrong'
  })),/grant rejected/);
  const token=await exchange(cfg,{grant_type:'refresh_token',refresh_token:'old'},async(url,options)=>{
    assert.equal(options.body.has('client_secret'),false);
    return Response.json({ok:true,token_type:'user',access_token:'new',refresh_token:'next'});
  });
  assert.equal(token.refresh,'next');
});

test('cancelled and expired callbacks do not store grants',async()=>{
  const {db}=await database({RELAY_DB:':memory:'});
  const env=fixture(),store=await vault(db,env);
  let calls=0;
  const request=async()=>{calls++;throw Error()};
  const auth=await beginOAuth('gmail',store,{env,request,port:0,ttl:3000});
  const state=new URL(auth.url).searchParams.get('state');
  const res=await fetch('http://127.0.0.1:'+auth.port+'/oauth/callback?error=access_denied&state='+state);
  assert.equal(res.status,400);
  assert.equal(await auth.done,'failed');
  const expired=await beginOAuth('gmail',store,{env,port:0,ttl:25,request});
  assert.equal(await expired.done,'expired');
  assert.equal(calls,0);
  assert.equal(await store.binding('gmail'),undefined);
  db.close();
});

test('isolated OAuth callbacks, real worker, three separate approvals and one mock receipt each', {timeout:35000},async t=>{
  const home=mkdtempSync(join(tmpdir(),'relay-oauth-'));
  const env={...fixture(),HOME:home,PATH:process.env.PATH,PORT:'0',RELAY_FIXTURE:'1',RELAY_WORKERS:'2',RELAY_DB:join(home,'private.sqlite')};
  const {db,tx}=await database(env);
  const store=await vault(db,env);
  let child;
  t.after(async()=>{
    if(child?.exitCode===null&&!child.signalCode){child.kill();await once(child,'exit')}
    db.close();rmSync(home,{recursive:true,force:true});
  });
  for(const p of ['gmail','slack','sheets']){
    let query,exchanges=0;
    const request=async(url,opts)=>{
      exchanges++;
      assert.equal(url,config(p,env).endpoint);
      assert.equal(opts.redirect,'error');
      assert.equal(opts.body.get('code'),'fake');
      assert.equal(opts.body.get('redirect_uri'),query.get('redirect_uri'));
      assert.equal(opts.body.has('client_secret'),p!=='slack');
      assert.equal(createHash('sha256').update(opts.body.get('code_verifier')).digest('base64url'),query.get('code_challenge'));
      const grant={scope:providers[p].scope,access_token:'fixture-token-'+p,refresh_token:'fixture-refresh',expires_in:3600};
      return Response.json(p==='slack'?{ok:true,authed_user:{...grant,token_type:'user'}}:grant);
    };
    const auth=await beginOAuth(p,store,{env,port:0,ttl:4000,request});
    query=new URL(auth.url).searchParams;
    assert.equal(query.get(p==='slack'?'user_scope':'scope'),providers[p].scope);
    assert.equal(query.has('client_secret'),false);
    const base='http://127.0.0.1:'+auth.port+'/oauth/callback?code=fake&state=';
    assert.equal((await fetch(base+'wrong')).status,400);
    assert.equal((await fetch(base+query.get('state'))).status,200);
    assert.equal(await auth.done,'connected');
    assert.equal(exchanges,1);
  }
  assert.ok((await connectionStatus(store,env)).every(s=>s.linked&&!s.issue));
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM oauth').all()),/fixture-token|fixture-refresh/);

  // Only this disposable coordinator has a mock transport. No production override or forwarding.
  const log=join(home,'writes');
  writeFileSync(log,'');
  const mock=join(home,'mock.mjs');
  writeFileSync(mock,`
    import {appendFileSync} from 'node:fs';
    globalThis.fetch=async(url,options)=>{
      const service={'gmail.googleapis.com':'gmail','slack.com':'slack','sheets.googleapis.com':'sheets'}[new URL(url).hostname];
      if(!service||options.headers.Authorization!=='Bearer fixture-token-'+service||options.method!=='POST')throw Error('Blocked');
      appendFileSync(${JSON.stringify(log)},service+'\\n');
      return Response.json({ok:true,id:'mock-mail',ts:'mock-slack',updates:{updatedRange:'mock-row'}});
    };
  `);
  child=spawn(process.execPath,['--import',mock,'src/server.mjs'],{env,stdio:['ignore','pipe','inherit']});
  const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(8000)});
  const origin=line.toString().trim().split(' ').at(-1);
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  async function api(path,body,expected=200){
    const response=await fetch(origin+path,body?{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','Idempotency-Key':'fixture-12'},body:JSON.stringify(body)}:{});
    const result=await response.json();
    assert.equal(response.status,expected,result.error);return result;
  }
  const status=await api('/api/connections');
  assert.ok(status.services.every(s=>s.linked));
  assert.doesNotMatch(JSON.stringify(status),/fixture-|test-secret|test-google|test-slack/);
  assert.equal((await fetch(origin+'/api/connections/start',{method:'POST',body:'{}'})).status,403);
  const nodes=[
    {type:'trigger'},{type:'transform',label:'Synthetic ticket'},{type:'summary'},
    {type:'gmail',target:'test@example.org',text:'Review',subject:'RelayForge QA',includeResult:true},
    {type:'slack',target:'C123456789',text:'Ticket received'},
    {type:'sheets',target:'fixtureSheetID',range:'Sheet1!A:B',text:'["fixture",42]'}
  ].map((n,i)=>({...n,id:'n'+i,x:i*140,y:100}));
  const edges=nodes.slice(1).map((n,i)=>({id:'e'+i,from:nodes[i].id,to:n.id,when:'always'}));
  const {id:base}=await api('/api/dag/graph',{graph:{nodes,edges},base:(await api('/api/dag')).version});
  const input={base,priority:'standard',timeout:false};
  const {id}=await api('/api/dag/run',input,201);
  const until=async predicate=>{
    for(let i=0;i<80;i++){
      const r=(await api('/api/dag')).runs[0];
      if(predicate(r))return r;
      await wait(100);
    }
    assert.fail('Workflow did not reach expected state');
  };
  const sent=[];
  for(const provider of ['gmail','slack','sheets']){
    const r=await until(x=>x.status==='waiting_review'&&x.review.action.type===provider);
    assert.equal(r.steps.n2.status,'succeeded');
    if(provider==='gmail')assert.match(r.review.action.text,/"words":2/);
    assert.equal(readFileSync(log,'utf8'),sent.join(''));
    await api('/api/dag/run/'+id+'/decide',{approve:true},400);
    await tx(async()=>{
      const row=db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id);
      assert.deepEqual(JSON.parse(row.state),r);
      const approved=decideWrite(r,'approve',await store.binding(provider));
      db.prepare('UPDATE dag_runs SET state=? WHERE id=?').run(JSON.stringify(approved),id);
    });
    sent.push(provider+'\n');
  }
  const final=await until(r=>r.status==='succeeded');
  assert.deepEqual(nodes.slice(3).map(n=>final.steps[n.id].receipt),['mock-mail','mock-slack','mock-row']);
  assert.equal((await api('/api/dag/run',input)).id,id);
  assert.equal(readFileSync(log,'utf8'),sent.join(''));
});

test('setup imports only expected settings, preserves the vault and refuses conflicting secrets',async t=>{
  const {googleSettings,slackSettings,saveSettings}=await import('../scripts/oauth-setup.mjs');
  const home=mkdtempSync(join(tmpdir(),'relay-setup-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const path=join(home,'.env'),key=randomBytes(32).toString('hex');
  writeFileSync(path,'RELAY_VAULT_KEY='+key+'\nGOOGLE_CLIENT_ID=\nSLACK_REDIRECT_URI=\n',{mode:0o600});
  const web={client_id:'abc.apps.googleusercontent.com',client_secret:'fake-client-123',redirect_uris:[]};
  assert.throws(()=>googleSettings(JSON.stringify({web})),/Register/);
  web.redirect_uris.push('http://127.0.0.1:4175/oauth/callback');
  saveSettings(path,googleSettings(JSON.stringify({web})));
  saveSettings(path,slackSettings('123.456'));
  const data=readFileSync(path,'utf8');
  assert.ok(data.includes('RELAY_VAULT_KEY='+key+'\n'));
  assert.match(data,/SLACK_OAUTH_MODE=desktop/);
  assert.throws(()=>saveSettings(path,slackSettings('123.789')),/differs/);
  assert.equal(readFileSync(path,'utf8'),data);
  assert.throws(()=>slackSettings('123.456\nX=evil'));
});
