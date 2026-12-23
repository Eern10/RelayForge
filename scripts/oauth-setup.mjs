import {readFileSync,writeFileSync,lstatSync,renameSync,rmSync,existsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {homedir} from 'node:os';

const googleCallback='http://127.0.0.1:4175/oauth/callback';
const slackCallback='http://localhost:4175/oauth/callback';
export function googleSettings(text) {
  let web;
  try { web=JSON.parse(text).web; } catch {}
  if(!web || typeof web.client_id!=='string' || !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(web.client_id)
    || typeof web.client_secret!=='string' || !/^[A-Za-z0-9._-]{10,256}$/.test(web.client_secret))
    throw Error('Choose a Google Web application client JSON with its client secret.');
  if(!Array.isArray(web.redirect_uris)||!web.redirect_uris.includes(googleCallback))
    throw Error('Register '+googleCallback+' in Google, then download the client file again.');
  return {GOOGLE_CLIENT_ID:web.client_id,GOOGLE_CLIENT_SECRET:web.client_secret,GOOGLE_REDIRECT_URI:googleCallback};
}
export function slackSettings(id) {
  if(!/^\d+\.\d+$/.test(id))throw Error('Use the numeric Slack Client ID with a dot, not a token or app ID.');
  return {SLACK_CLIENT_ID:id,SLACK_OAUTH_MODE:'desktop',SLACK_REDIRECT_URI:slackCallback};
}
export function saveSettings(path,settings){
  const stat=lstatSync(path);
  if(!stat.isFile() || (stat.mode & 0o077))throw Error('Use a private regular .env file with permissions 600.');
  const before=readFileSync(path,'utf8');
  const current=parseEnv(before);
  if(!/^[a-f0-9]{64}$/i.test(current.RELAY_VAULT_KEY||''))throw Error('A valid existing vault key is required. Do not replace it.');
  if(settings.SLACK_CLIENT_ID && current.SLACK_CLIENT_SECRET)throw Error('Existing Slack bot configuration detected. No change made.');
  let result=before;
  for(const [key,value] of Object.entries(settings)){
    if(current[key] && current[key]!==value)throw Error('Existing '+key+' differs. No change made.');
    const pattern=new RegExp('^'+key+'=[^\\r\\n]*','gm');
    if((result.match(pattern)||[]).length>1)throw Error('Duplicate '+key+' in .env');
    if(Object.hasOwn(current,key)&&!pattern.test(result))throw Error('Use a simple KEY=value line for '+key);
    pattern.lastIndex=0;
    result=pattern.test(result)?result.replace(pattern,()=>key+'='+value):result.trimEnd()+'\n'+key+'='+value+'\n';
  }
  const after=parseEnv(result);
  for(const [k,v] of Object.entries({...current,...settings}))if(after[k]!==v)throw Error('Configuration validation failed.');
  const temp=path+'.'+randomUUID();
  try{
    writeFileSync(temp,result,{mode:0o600,flag:'wx'});
    if(readFileSync(path,'utf8')!==before)throw Error('.env changed. Run setup again.');
    renameSync(temp,path);
  }finally{rmSync(temp,{force:true})}
}
async function setup(){
  if(!process.stdin.isTTY)throw Error('Run in the VS Code terminal.');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{
    const which=await rl.question('Configure google, gmail_read or slack? ');
    let settings;
    if(['google','gmail_read'].includes(which.trim())){
      const raw=(await rl.question('Path to the downloaded Google client JSON, outside this project: ')).trim();
      const path=resolve(raw.replace(/^["']|["']$/g,'').replace(/^~\//,homedir()+'/'));
      const rel=relative(process.cwd(),path);
      if(!rel.startsWith('../')&&!isAbsolute(rel))throw Error('Keep the credentials file outside the project.');
      if(!existsSync(path)||!lstatSync(path).isFile()||lstatSync(path).size>65536)throw Error('Choose a small regular client JSON file.');
      settings=googleSettings(readFileSync(path,'utf8'));
      if(which.trim()==='gmail_read'){
        const account=(await rl.question('Dedicated test address: ')).trim().toLowerCase();
        const label=(await rl.question('Existing dedicated test label ID (Label_ followed by digits): ')).trim();
        if(!/^[\w.+-]+@[\w.-]+\.[a-z]+$/.test(account)||!/^Label_\d+$/.test(label))throw Error('Invalid pilot address or label ID');
        const current=parseEnv(readFileSync('.env','utf8'));
        if([current.GOOGLE_CLIENT_ID,current.GOOGLE_LABELS_CLIENT_ID].includes(settings.GOOGLE_CLIENT_ID))throw Error('Create an independent read client first.');
        settings={GOOGLE_READ_CLIENT_ID:settings.GOOGLE_CLIENT_ID,GOOGLE_READ_CLIENT_SECRET:settings.GOOGLE_CLIENT_SECRET,RELAY_MAIL_ACCOUNT:account,RELAY_MAIL_LABEL:label};
      }
    }else if(which.trim()==='slack'){
      settings=slackSettings((await rl.question('Slack desktop PKCE Client ID only (future posts as you): ')).trim());
    }else throw Error('Choose google, gmail_read or slack.');
    if(await rl.question('Save these settings to the private local .env? Type yes: ')!=='yes')return;
    saveSettings('.env',settings);
    console.log('Settings saved. Restart the local coordinator to use the buttons, or use npm run connect from this terminal.');
  }finally{rl.close()}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)setup().catch(e=>{
  console.error(e.code?'Unable to access the configuration files. Check file paths and permissions.':e.message);
  process.exitCode=1;
});
