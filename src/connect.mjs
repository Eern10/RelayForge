import {audit,install} from './governance.mjs';
import {database} from './database.mjs';
import {providers,vault,mailScopes} from './providers.mjs';
import {beginOAuth,connectionStatus} from './oauth.mjs';
import {mkdirSync} from 'node:fs';
process.umask(0o077);
const [provider,action]=process.argv.slice(2);
if(provider!=='status'&&!Object.hasOwn(providers,provider)&&!Object.hasOwn(mailScopes,provider))throw Error('Choose gmail, slack, sheets or status');
mkdirSync('data',{recursive:true});
const {db,tx}=await database();
try{
  if(provider!=='status')await install({db,tx});
  const store=await vault(db);
  if(provider==='status'){
    for(const p of Object.keys(mailScopes))console.log(p,(await store.inspect(p)).status||'No grant');
    for(const {provider,linked,mode,issue} of await connectionStatus(store))
      console.log(provider,mode,linked?'Grant stored':'No grant',issue||'Configuration present');
  }else if(action==='disconnect'){
    await tx(async()=>{await store.remove(provider);await audit(db,'terminal','credential.disconnect',provider)});
    console.log('Local grant removed. Revoke access at the provider too.');
  }else{
    if(action)throw Error('Unknown action');
    if(Object.hasOwn(mailScopes,provider)){
      if(!process.stdin.isTTY)throw Error('Use a private interactive terminal');
      const rl=(await import('node:readline/promises')).createInterface({input:process.stdin,output:process.stdout});
      const scope=mailScopes[provider].scope;
      const choice=await rl.question('Mailbox-wide permission '+scope+'. Type '+provider+' to consent: ');rl.close();
      if(choice!==provider)throw Error('Consent cancelled');
    }
    const auth=await beginOAuth(provider,store);
    console.log('Open this private authorization link in your browser within five minutes:\n'+auth.url);
    const result=await auth.done;
    await tx(()=>audit(db,'terminal','credential.'+result,provider));
    console.log(provider,result);
    if(result!=='connected')process.exitCode=1;
  }
}finally{await db.close()}
