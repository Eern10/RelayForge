import {DatabaseSync,backup} from 'node:sqlite';
import {closeSync,openSync,chmodSync,rmSync} from 'node:fs';
import {vault} from './providers.mjs';
import {validateDag} from '../public/dag.mjs';
export async function verify(db,env){
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Integrity check failed');
  const names=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
  for(const name of ['runs','dag_runs','prefs','revisions','deliveries','oauth'])if(!names.has(name))throw Error('Missing required table');
  if(names.has('rf_space')){
    if(db.prepare('SELECT version FROM rf_space WHERE slot=1').get()?.version!==1)throw Error('Unknown backup schema');
    for(const name of ['rf_audit','rf_members','rf_sessions','rf_effects'])if(!names.has(name))throw Error('Incomplete workspace schema');
  }
  for(const row of db.prepare('SELECT graph FROM revisions').iterate())validateDag(JSON.parse(row.graph));
  for(const row of db.prepare('SELECT state FROM dag_runs').iterate())validateDag(JSON.parse(row.state).graph);
  const store=await vault(db,env);
  const grants=db.prepare('SELECT provider FROM oauth').all();
  for(const {provider} of grants)if((await store.inspect(provider)).status==='unavailable')throw Error('Credential integrity check failed. Supply the original separate vault key.');
  return {integrity:'ok',grants:grants.length,runs:db.prepare('SELECT count(*) n FROM dag_runs').get().n,
    revisions:db.prepare('SELECT count(*) n FROM revisions').get().n};
}
export async function copyDatabase(source,destination,env,restore=false){
  const input=new DatabaseSync(source,{readOnly:true});
  let created=false,out;
  try{
    closeSync(openSync(destination,'wx',0o600));created=true;
    await backup(input,destination);
    chmodSync(destination,0o600);
    out=new DatabaseSync(destination);
    out.exec('PRAGMA trusted_schema=OFF');
    const report=await verify(out,env);
    const has=table=>out.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
    if(has('rf_sessions'))out.exec('DELETE FROM rf_sessions');
    if(has('leases'))out.exec('DELETE FROM leases');
    if(has('worker_presence'))out.exec('DELETE FROM worker_presence');
    // A restored copy is quarantined. Boot requires a separate offline cutover decision.
    if(restore)out.exec('CREATE TABLE IF NOT EXISTS rf_quarantine(blocked INTEGER); INSERT INTO rf_quarantine VALUES(1)');
    out.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    out.close();out=null;
    return {...report,quarantined:restore};
  }catch(e){
    out?.close();
    if(created)for(const suffix of ['','-shm','-wal'])rmSync(destination+suffix,{force:true});
    throw e;
  }finally{input.close()}
}
