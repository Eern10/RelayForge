import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
const FORMAT='relayforge.audit.attestation.v1';
export const MAX_AUDIT_EXPORT=10000;
function keyObject(key,kind){
  const k=key?.type===kind?key:kind==='private'?createPrivateKey(key):createPublicKey(key);
  if(k.type!==kind||k.asymmetricKeyType!=='ed25519')throw Error('An Ed25519 signing key is required');
  return k;
}
function eventRow(row){
  if(typeof row.event!=='string'||row.event.length>128||!Number.isSafeInteger(row.at)||row.at<0||
     typeof row.actor!=='string'||row.actor.length>128||typeof row.action!=='string'||row.action.length>128||
     typeof row.subject!=='string'||row.subject.length>256)throw Error('Invalid audit event');
  return [row.event,row.at,row.actor,row.action,row.subject];
}
const hash=(value)=>createHash('sha256').update(value).digest('hex');
const fingerprint=(key)=>hash(key.export({type:'spki',format:'der'}));
function payload({workspace,createdAt,events}){
  if(typeof workspace!=='string'||!/^[a-zA-Z0-9_-]{2,64}$/.test(workspace)||
     !Number.isSafeInteger(createdAt)||createdAt<0||!Array.isArray(events)||events.length>MAX_AUDIT_EXPORT)
    throw Error('Invalid audit export');
  const seen=new Set();
  for(const row of events){if(!Array.isArray(row)||row.length!==5)throw Error('Invalid event');
    eventRow({event:row[0],at:row[1],actor:row[2],action:row[3],subject:row[4]});
    if(seen.has(row[0]))throw Error('Duplicate event');seen.add(row[0]);}
  return Buffer.from(JSON.stringify([FORMAT,workspace,createdAt,events]));
}
export function signAudit({workspace,rows},privateKey,createdAt=Date.now()){
  const key=keyObject(privateKey,'private');
  const events=rows.map(eventRow).sort((a,b)=>a[1]-b[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0));
  const data={workspace,createdAt,events};
  const bytes=payload(data);
  return {format:FORMAT,...data,count:events.length,digest:hash(bytes),
    signer:fingerprint(createPublicKey(key)),signature:sign(null,bytes,key).toString('base64')};
}
export function verifyAudit(envelope,trustedPublicKey,expectedWorkspace){
  try{
    const key=keyObject(trustedPublicKey,'public');
    if(!envelope||envelope.format!==FORMAT||envelope.workspace!==expectedWorkspace||
       envelope.count!==envelope.events?.length||envelope.signer!==fingerprint(key)||
       typeof envelope.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature))return false;
    const bytes=payload(envelope);
    return envelope.digest===hash(bytes)&&verify(null,bytes,key,Buffer.from(envelope.signature,'base64'));
  }catch{return false;}
}
// This reads only audit metadata. It neither signs secrets nor modifies history.
export async function auditSnapshot(db){
  const row=await db.prepare('SELECT workspace FROM rf_space WHERE slot=1').get();
  if(!row)throw Error('Workspace not found');
  const rows=await db.prepare('SELECT event,at,actor,action,subject FROM rf_audit ORDER BY at,event LIMIT ?').all(MAX_AUDIT_EXPORT+1);
  if(rows.length>MAX_AUDIT_EXPORT)throw Error('Audit export exceeds bounded record count; archive through authorized operations');
  return {workspace:row.workspace,rows};
}
