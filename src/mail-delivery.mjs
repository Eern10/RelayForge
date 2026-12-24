// Submission and delivery are separate outcomes. Read only the specific Gmail
// thread correlated to a previously accepted RelayForge provider receipt.
import {gmail} from './mail-gmail.mjs';
import {audit} from './governance.mjs';
const idValid=x=>typeof x==='string'&&/^[a-fA-F0-9]{8,64}$/.test(x);
const addr=x=>typeof x==='string'&&/^[\w.%+-]+@[\w.-]+\.[a-z]+$/i.test(x);
const headers=(m,n)=>(m.payload?.headers||[]).filter(h=>h.name?.toLowerCase()===n).map(h=>String(h.value||''));
const h=(m,n)=>headers(m,n)[0]||'';
const uniqueHeaders=(m,names)=>names.every(n=>headers(m,n).length===1);
const address=s=>((s.match(/<([^<>]+)>\s*$/)||[])[1]||s).trim().toLowerCase();
const reference=(m,id)=>[...headers(m,'in-reply-to'),...headers(m,'references')].some(x=>x.split(/\s+/).includes(id));
function statusParts(p,inside=false,depth=0){
 if(!p||depth>12)return [];
 const isStatus=inside||p.mimeType==='message/delivery-status';
 const data=p.body?.data;
 let items=[];
 if(isStatus&&typeof data==='string'&&data.length<=16000&&/^[\w=-]+$/.test(data)){
  items.push(Buffer.from(data,'base64url').toString('utf8'));
 }
 for(const child of (p.parts||[]).slice(0,25))items.push(...statusParts(child,isStatus,depth+1));
 return items.slice(0,10);
}
export function matchingBounce(message,{target,originalId,threadId,acceptedAt}){
 if(!idValid(message?.id)||message.threadId!==threadId||!Number.isFinite(Number(message.internalDate))||Number(message.internalDate)<acceptedAt-5000)return null;
 // A contradictory singleton header is not reliable delivery evidence.
 if(!uniqueHeaders(message,['from','return-path','auto-submitted','content-type'])||
    !['mailer-daemon@googlemail.com','mailer-daemon@gmail.com'].includes(address(h(message,'from')))||
    !headers(message,'return-path').every(x=>x.trim()==='<>')||!headers(message,'return-path').length||
    !/^auto-replied$/i.test(h(message,'auto-submitted'))||
    !reference(message,originalId)||message.payload?.mimeType!=='multipart/report'||
    !/report-type\s*=\s*"?delivery-status/i.test(h(message,'content-type')))return null;
 for(const data of statusParts(message.payload)){
  // Parse a single delivery-status recipient block, not arbitrary email text.
  for(const block of data.replace(/\r\n/g,'\n').split(/\n\n+/)){
   const recipient=block.match(/^Final-Recipient:\s*rfc822;\s*([^\s]+)\s*$/im)?.[1]?.toLowerCase();
   const status=block.match(/^Status:\s*(5\.\d{1,3}\.\d{1,3})\s*$/im)?.[1];
   if(recipient!==target.toLowerCase()||!status||!/^Action:\s*failed\s*$/im.test(block))continue;
   const smtp=block.match(/^Diagnostic-Code:\s*smtp;\s*(\d{3})/im)?.[1];
   return {status:'bounced',code:smtp? smtp+' '+status:status,reason:status==='5.1.1'?'Recipient address not found':'Permanent delivery failure',noticeId:message.id,checkedAt:Date.now()};
  }
 }
 return null;
}
export async function inspectDelivery({run,node,store,account,request=fetch}){
 const n=run?.graph?.nodes?.find(n=>n.id===node&&n.type==='gmail'),step=run?.steps?.[node];
 if(!n||!addr(n.target)||step?.status!=='succeeded'||!idValid(step.receipt))throw Error('Select an accepted Gmail send.');
 if(step.delivery?.status==='bounced')return step.delivery;
 if(!addr(account))throw Error('Configure the authorized pilot account.');
 const binding=await store.binding('gmail_read');
 if(!binding)throw Error('Gmail read-only connection required');
 const token=await store.access('gmail_read',binding),api=gmail(token,request);
 if((await api('profile')).emailAddress?.toLowerCase()!==account.toLowerCase())throw Error('Read account mismatch');
 const sent=await api('messages/'+step.receipt,{format:'metadata'});
 const originalId=h(sent,'message-id'),threadId=sent.threadId;
 if(sent.id!==step.receipt||!sent.labelIds?.includes('SENT')||!idValid(threadId)||
    !uniqueHeaders(sent,['message-id','from','to'])||
    address(h(sent,'from'))!==account.toLowerCase()||address(h(sent,'to'))!==n.target.toLowerCase()||
    !/^<[^<>\s]{1,220}>$/.test(originalId))throw Error('Sent message could not be correlated');
 const acceptedAt=run.events.findLast(e=>e.node===node&&e.kind==='succeeded')?.at||run.created;
 const thread=await api('threads/'+threadId,{format:'metadata'});
 if(thread.id!==threadId||!Array.isArray(thread.messages)||thread.messages.length>30)throw Error('Thread exceeds verification bound');
 const candidates=thread.messages.filter(m=>idValid(m.id)&&m.id!==sent.id&&reference(m,originalId)&&['mailer-daemon@googlemail.com','mailer-daemon@gmail.com'].includes(address(h(m,'from')))).slice(0,5);
 for(const candidate of candidates){
  const full=await api('messages/'+candidate.id,{format:'full'});
  if(full.id!==candidate.id)continue;
  const bounce=matchingBounce(full,{target:n.target,originalId,threadId,acceptedAt});
  if(bounce)return bounce;
 }
 // A same-account recipient inbox is direct evidence of receipt, not merely acceptance.
 if(n.target.toLowerCase()===account.toLowerCase()&&sent.labelIds?.includes('INBOX')){
  return {status:'recipient_inbox_confirmed',reason:'The exact correlated Gmail message is present in the authorized recipient inbox.',checkedAt:Date.now()};
 }
 return {status:'accepted_unverified',reason:'Gmail accepted the submission; no correlated permanent bounce found. Delivery is not confirmed.',checkedAt:Date.now()};
}
export async function reconcileDelivery({db,tx,findDag,saveDag,store,account,actor,runId,node,request}){
 if(!/^[a-f0-9-]{36}$/i.test(runId)||typeof node!=='string'||node.length>100)throw Error('Invalid run');
 const run=await findDag(runId);
 if(!run)throw Error('Run not found');
 const previous=run.steps?.[node]?.delivery;
 if(previous?.status==='bounced')return previous;
 const result=await inspectDelivery({run,node,store,account,request});
 return tx(async()=>{
  const current=await findDag(runId),step=current?.steps?.[node];
  if(!step||step.receipt!==run.steps[node].receipt||step.status!=='succeeded')throw Error('Run changed');
  if(step.delivery?.status==='bounced')return step.delivery;
  step.delivery=result;
  const confirmed=result.status==='recipient_inbox_confirmed';
  current.events.push({node,type:'gmail',kind:result.status==='bounced'?'delivery_bounced':confirmed?'delivery_confirmed':'delivery_unverified',message:result.status==='bounced'?'Gmail bounce · '+result.code+' · '+result.reason:confirmed?'Exact message verified in authorized recipient inbox':'Gmail accepted; provider delivery unverified',at:result.checkedAt,attempt:1});
  await saveDag(current);
  await audit(db,actor,result.status==='bounced'?'delivery.bounced':confirmed?'delivery.inbox_confirmed':'delivery.checked',runId);
  return result;
 });
}

// A human receipt acknowledgement is scoped to one already accepted message.
// It is not a provider receipt and never performs a send. A correlated bounce remains authoritative.
export async function confirmRecipientReceipt({db,tx,findDag,saveDag,actor,runId,node,receipt,confirmed}){
 if(!/^[a-f0-9-]{36}$/i.test(runId)||typeof node!=='string'||node.length>100||!idValid(receipt)||confirmed!==true)throw Error('Explicit receipt acknowledgement required');
 return tx(async()=>{
  const run=await findDag(runId),n=run?.graph?.nodes?.find(x=>x.id===node&&x.type==='gmail'),step=run?.steps?.[node];
  if(!n||!addr(n.target)||step?.status!=='succeeded'||step.receipt!==receipt||step.delivery?.status==='bounced')throw Error('Select the exact accepted, non-bounced Gmail message');
  if(step.recipientConfirmation?.receipt===receipt)return step.recipientConfirmation;
  const evidence={receipt,source:'operator_attestation',confirmedAt:Date.now()};
  step.recipientConfirmation=evidence;
  run.events.push({node,type:'gmail',kind:'recipient_confirmed',message:'Operator confirmed receipt in the recipient inbox; not a provider delivery receipt',at:evidence.confirmedAt,attempt:1});
  await saveDag(run);await audit(db,actor,'delivery.recipient_acknowledged',runId);return evidence;
 });
}
