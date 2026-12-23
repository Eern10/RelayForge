import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {config,exchange,providers} from './providers.mjs';

export async function connectionStatus(store,env=process.env) {
  const services=[];
  for (const [provider,{scope}] of Object.entries(providers)) {
    let issue=null;
    try { store.check(); config(provider,env); }
    catch(e) { issue=e instanceof TypeError?'Invalid callback URL':e.message; }
    const binding=await store.binding(provider);
    services.push({provider,scope,issue,status:issue?'unavailable':'configured',...await store.inspect(provider),linked:!!binding,reference:binding?.slice(0,8),
      mode:provider==='slack'?(env.SLACK_OAUTH_MODE==='desktop'?'user':'bot'):'user'});
  }
  return services;
}

// Only one callback is accepted, in the process that generated the verifier.
export async function beginOAuth(provider,store,{env=process.env,request=fetch,port=4175,ttl=300000}={}) {
  store.check();
  const cfg=config(provider,env);
  const {client_id,redirect_uri,scope,desktop}=cfg;
  const pilot=['gmail_read','gmail_labels'].includes(provider);
  if(pilot&&(!/^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(env.RELAY_MAIL_ACCOUNT||'')||(!/^Label_\d+$/.test(env.RELAY_MAIL_LABEL||'')&&env.RELAY_MAIL_LABEL_NAME!=='RelayForge/Pilot')))throw Error('Set a dedicated test mailbox and label first');
  const original=await store.binding(provider);
  const state=randomBytes(32).toString('hex');
  const verifier=randomBytes(48).toString('base64url');
  const params=new URLSearchParams({client_id,redirect_uri,state,response_type:'code'});
  params.set(desktop?'user_scope':'scope',scope);
  if(provider!=='slack'){
    params.set('prompt','consent');
    params.set('access_type','offline');
  }
  const pkce=provider!=='slack'||desktop;
  if(pkce){
    params.set('code_challenge_method','S256');
    params.set('code_challenge',createHash('sha256').update(verifier).digest('base64url'));
  }
  let used=false,timer,finish;
  const done=new Promise(resolve=>{finish=resolve});
  const deadline=Date.now()+ttl;
  function close(result='expired'){
    used=true;
    clearTimeout(timer);
    server.close();
    finish(result);
  }
  const server=createServer({requestTimeout:10000,headersTimeout:8000},async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Content-Type','text/plain; charset=utf-8');
    if (!req.url.startsWith('/oauth/callback?')) { res.writeHead(404); res.end(); return; }
    const url=new URL(req.url,'http://localhost');
    const q=url.searchParams;
    const address=server.address();
    const accepted=address && ['localhost:'+address.port,'127.0.0.1:'+address.port,new URL(redirect_uri).host];
    if(used||Date.now()>=deadline||req.method!=='GET'||!accepted?.includes(req.headers.host)||
       url.pathname!=='/oauth/callback'||q.getAll('state').length!==1||q.get('state')!==state){
      res.writeHead(400);res.end('Invalid or expired authorization.');return;
    }
    used=true;
    clearTimeout(timer);
    let result='failed';
    try{
      const code=q.get('code');
      if(q.has('error')||q.getAll('code').length!==1||!code||code.length>4096)throw Error();
      const grant=await exchange(cfg,{code,redirect_uri,grant_type:'authorization_code',
        ...(pkce?{code_verifier:verifier}:{})},request);
      if(pilot){
        const {gmail}=await import('./mail-gmail.mjs');
        const api=gmail(grant.access,request);
        if((await api('profile')).emailAddress?.toLowerCase()!==env.RELAY_MAIL_ACCOUNT.toLowerCase())throw Error();
        const label=env.RELAY_MAIL_LABEL?await api('labels/'+env.RELAY_MAIL_LABEL):(await api('labels',{fields:'labels(id,name,type)'})).labels.find(l=>l.name===env.RELAY_MAIL_LABEL_NAME);
        if(label?.type!=='user'||!/^Label_\d+$/.test(label.id)||env.RELAY_MAIL_LABEL&&label.id!==env.RELAY_MAIL_LABEL)throw Error('Pilot label unavailable');
        grant.pilotLabel=label.id;
      }
      if(await store.binding(provider)!==original)throw Error();
      await store.connect(provider,grant);
      result='connected';
      res.end('Connected. Return to RelayForge and refresh the connection status. No message or row was sent.');
    }catch{
      res.writeHead(400);
      res.end('Authorization did not complete. Check scopes and callback settings, then try again.');
    }finally{close(result)}
  });
  server.on('clientError',(_error,socket)=>socket.destroy());
  server.listen(port,'127.0.0.1');
  try {await once(server,'listening')}catch{throw Error('Local callback port unavailable. Finish any open connection first.')}
  timer=setTimeout(()=>close(),ttl);
  return {url:cfg.authorize+'?'+params,port:server.address().port,done,close};
}
