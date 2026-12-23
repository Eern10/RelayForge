import {copyDatabase} from '../src/backup.mjs';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
process.umask(0o077);
const [mode,input,output]=process.argv.slice(2);
if(process.env.RELAY_PG_URL||process.env.RELAY_PG_HOST)throw Error('SQLite only. Use PostgreSQL native backups.');
if(!['backup','restore'].includes(mode))throw Error('Choose backup or restore');
const restore=mode==='restore';
if(restore&&(!input||!output))throw Error('Supply a snapshot and a new destination');
const folder=resolve('.local/backups');
mkdirSync(folder,{recursive:true,mode:0o700});
const dest=resolve(restore?output:input||folder+'/relay-'+Date.now()+'.sqlite');
if(!dest.startsWith(resolve('.local')+'/')||!dest.endsWith('.sqlite'))throw Error('Use a new private .local/*.sqlite path');
try{
 const result=await copyDatabase(restore?input:process.env.RELAY_DB||'data/relayforge.sqlite',dest,process.env,restore);
 console.log({...result,file:dest.slice(process.cwd().length+1)});
}catch{console.error('Copy failed. Check integrity, vault key, paths and free space. Existing destinations are never overwritten.');process.exitCode=1}
