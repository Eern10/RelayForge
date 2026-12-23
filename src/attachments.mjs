import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,writeFileSync,chmodSync} from 'node:fs';
import {join,basename} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {reviewedAction} from '../public/dag.mjs';

export function attachmentReference(v){
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='mediaType,name,sha256,size'||
      !['image/jpeg','image/png'].includes(v.mediaType)||v.name!==(v.mediaType==='image/jpeg'?'photo.jpg':'photo.png')||
      !/^[a-f0-9]{64}$/.test(v.sha256)||!Number.isInteger(v.size)||v.size<4||v.size>5*1024*1024)
    throw Error('Invalid image attachment reference');
  return {name:v.name,mediaType:v.mediaType,sha256:v.sha256,size:v.size};
}

export function reviewedMailAction(node,output,mail){
  const action=reviewedAction(node,output);
  if(node.type!=='gmail'&&(node.attachment!==undefined||node.requireAttachment!==undefined))throw Error('Only Gmail supports attachments');
  if(node.requireAttachment!==undefined&&typeof node.requireAttachment!=='boolean')throw Error('Invalid attachment requirement');
  if(node.requireAttachment&&!node.attachment)throw Error('Select the required photo before saving');
  if(mail){
    if(node.type!=='gmail'||node.attachment||!/^<[^<>\s]{1,100}@[^<>\s]{1,100}>$/.test(mail.inReplyTo)||!/^[a-f0-9]+$/i.test(mail.threadId))throw Error('Invalid mail context');
    action.threadId=mail.threadId;action.inReplyTo=mail.inReplyTo;
  }
  if(node.attachment!==undefined)action.attachment=attachmentReference(node.attachment);
  return action;
}
export function validateMailAttachments(graph,{load=loadAttachment}={}){
  for(const n of graph.nodes)if(n.attachment!==undefined||n.requireAttachment!==undefined){
    const action=reviewedMailAction(n,{values:['validation']});
    if(action.attachment)load(action.attachment);
  }
}
export function prepareMailReview(run,now){
  if(run.status!=='waiting_review'||!run.review)return run;
  const n=run.graph.nodes.find(v=>v.id===run.review.node);
  if(!n?.attachment&&!n?.requireAttachment)return run;
  try{
    run.review.action=reviewedMailAction(n,run.steps[n.id].output);
    if(run.review.action.attachment)loadAttachment(run.review.action.attachment);
  }catch{
    run.steps[n.id].status=run.status='failed';
    delete run.review;
    run.events.push({node:n.id,type:n.type,kind:'failed',message:'Required local attachment unavailable or changed. No request sent.',at:now,attempt:1});
  }
  return run;
}


const defaultDir=fileURLToPath(new URL('../data/mail-attachments/',import.meta.url));
const max=5*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
// Some camera JPEGs include a bounded metadata trailer after the EOI marker.
const typeOf=bytes=>bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.lastIndexOf(Buffer.from([255,217]))>=3&&bytes.length-bytes.lastIndexOf(Buffer.from([255,217]))<=65536?'image/jpeg':
  bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':null;
function key(env){if(!/^[a-f0-9]{64}$/i.test(env.RELAY_VAULT_KEY||''))throw Error('Local vault key unavailable');return Buffer.from(env.RELAY_VAULT_KEY,'hex')}
function folder(dir){mkdirSync(dir,{mode:0o700,recursive:true});const stat=lstatSync(dir);if(!stat.isDirectory()||stat.mode&0o077)throw Error('Use a private attachment directory');}
function regular(p,limit){const st=lstatSync(p);if(!st.isFile()||st.size>limit)throw Error('Invalid attachment file');return readFileSync(p)}
export function importAttachment(path,{dir=defaultDir,env=process.env}={}){
  const bytes=regular(path,max),mediaType=typeOf(bytes);
  if(!mediaType||!bytes.length)throw Error('Choose a JPEG or PNG image up to 5 MiB');
  folder(dir);
  const sha256=hash(bytes), name='photo.'+(mediaType==='image/jpeg'?'jpg':'png');
  const ref=attachmentReference({name,mediaType,sha256,size:bytes.length});
  const blob=join(dir,sha256+'.sealed'), meta=join(dir,sha256+'.json');
  if(existsSync(blob)||existsSync(meta)){
    if(!existsSync(blob)||!existsSync(meta))throw Error('Incomplete existing attachment; inspect before retrying');
    loadAttachment(ref,{dir,env});return ref;
  }
  if(readdirSync(dir).filter(n=>n.endsWith('.json')).length>=32)throw Error('Local attachment limit reached');
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(env),iv);
  cipher.setAAD(Buffer.from(JSON.stringify(ref)));
  const sealed=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
  writeFileSync(blob,sealed,{mode:0o600,flag:'wx'});
  writeFileSync(meta,JSON.stringify(ref),{mode:0o600,flag:'wx'});
  return ref;
}
export function listAttachments({dir=defaultDir}={}){
  if(!existsSync(dir))return [];
  folder(dir);
  return readdirSync(dir).filter(n=>/^[a-f0-9]{64}\.json$/.test(n)).slice(0,32).map(n=>{
    const ref=attachmentReference(JSON.parse(regular(join(dir,n),1024).toString()));
    if(n!==ref.sha256+'.json')throw Error('Invalid attachment metadata');
    return ref;
  });
}
export function loadAttachment(ref,{dir=defaultDir,env=process.env}={}){
  ref=attachmentReference(ref);folder(dir);
  const meta=attachmentReference(JSON.parse(regular(join(dir,ref.sha256+'.json'),1024).toString()));
  if(JSON.stringify(meta)!==JSON.stringify(ref))throw Error('Attachment reference changed');
  const raw=regular(join(dir,ref.sha256+'.sealed'),max+28);
  if(raw.length!==ref.size+28)throw Error('Attachment size changed');
  const cipher=createDecipheriv('aes-256-gcm',key(env),raw.subarray(0,12));
  cipher.setAAD(Buffer.from(JSON.stringify(ref)));cipher.setAuthTag(raw.subarray(-16));
  const bytes=Buffer.concat([cipher.update(raw.subarray(12,-16)),cipher.final()]);
  if(bytes.length!==ref.size||hash(bytes)!==ref.sha256||typeOf(bytes)!==ref.mediaType)throw Error('Attachment content changed');
  return bytes;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{if(!process.argv[2])throw Error('Use npm run attachment:import -- /path/to/photo.jpg');console.log(JSON.stringify(importAttachment(process.argv[2])));}
  catch(e){console.error('Attachment import failed: '+e.message);process.exitCode=1;}
}
