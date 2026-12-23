// Offline SQLite audit attestation. No network, no plaintext credential lookup,
// no implicit key generation or publication; caller owns the separate signing key.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,statSync} from 'node:fs';
import {createPrivateKey,createPublicKey} from 'node:crypto';
import {signAudit,verifyAudit,auditSnapshot} from '../src/audit-integrity.mjs';
process.umask(0o077);
const [mode,...args]=process.argv.slice(2);
try{
  if(mode==='sign'&&args.length===3){
    const [database,keyPath,output]=args;
    if((statSync(keyPath).mode&0o077)!==0)throw Error('Private signing key permissions must be restricted');
    const key=createPrivateKey(readFileSync(keyPath));
    const db=new DatabaseSync(database,{readOnly:true});
    try{
      db.exec('BEGIN');
      const envelope=signAudit(await auditSnapshot(db),key);
      db.exec('COMMIT');
      writeFileSync(output,JSON.stringify(envelope,null,2)+'\n',{flag:'wx',mode:0o600});
      console.log('Signed audit metadata:',envelope.count,'events. Store separately from the database.');
    }finally{db.close()}
  }else if(mode==='verify'&&args.length===3){
    const [input,publicKey,workspace]=args;
    if(statSync(input).size>16*1024*1024)throw Error('Audit export too large');
    const ok=verifyAudit(JSON.parse(readFileSync(input,'utf8')),createPublicKey(readFileSync(publicKey)),workspace);
    console.log(ok?'Audit attestation valid.':'Audit attestation invalid.');
    if(!ok)process.exitCode=1;
  }else throw Error('Use sign DB PRIVATE_KEY NEW_OUTPUT, or verify EXPORT TRUSTED_PUBLIC_KEY EXPECTED_WORKSPACE');
}catch(e){console.error('Audit operation failed:',e.message);process.exitCode=1;}
