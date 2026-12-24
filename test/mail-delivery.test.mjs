import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingBounce,inspectDelivery,reconcileDelivery,confirmRecipientReceipt} from '../src/mail-delivery.mjs';
const recipient='person@example.invalid',account='sender@example.invalid',sentId='123456789abc',threadId='123456789abc',noticeId='0123456789ab',orig='<original@example.invalid>',time=Date.now();
const head=values=>Object.entries(values).map(([name,value])=>({name,value}));
const encoded=Buffer.from('Final-Recipient: rfc822; '+recipient+'\r\nAction: failed\r\nStatus: 5.1.1\r\nDiagnostic-Code: smtp; 550 recipient not found\r\n').toString('base64url');
const bounce={id:noticeId,threadId,internalDate:String(time+1000),payload:{mimeType:'multipart/report',headers:head({'From':'Mail Delivery Subsystem <mailer-daemon@googlemail.com>','Return-Path':'<>','In-Reply-To':orig,'Auto-Submitted':'auto-replied','Content-Type':'multipart/report; report-type=delivery-status'}),parts:[{mimeType:'message/delivery-status',parts:[{mimeType:'text/plain',body:{data:encoded}}]}]}};
const sent={id:sentId,threadId,labelIds:['SENT'],payload:{headers:head({'Message-ID':orig,From:account,To:recipient})}};
const parameters={target:recipient,originalId:orig,threadId,acceptedAt:time};
const run={id:'11111111-1111-4111-8111-111111111111',created:time,graph:{nodes:[{id:'delivery',type:'gmail',target:recipient}]},steps:{delivery:{status:'succeeded',receipt:sentId}},events:[{node:'delivery',kind:'succeeded',at:time}]};
const store={binding:async()=> 'read-binding',access:async()=> 'test-only'};
test('accept only matching protocol DSN, not body text, other recipient, wrong original or forged sender',()=>{
 assert.equal(matchingBounce(bounce,parameters).code,'550 5.1.1');
 assert.equal(matchingBounce(bounce,{...parameters,target:'wrong@example.invalid'}),null);
 assert.equal(matchingBounce(bounce,{...parameters,originalId:'<other@example.invalid>'}),null);
 assert.equal(matchingBounce({...bounce,threadId:'ffffffffffff'},parameters),null);
 const falseNotice=structuredClone(bounce);falseNotice.payload.headers.find(h=>h.name==='From').value='fake@example.invalid';
 assert.equal(matchingBounce(falseNotice,parameters),null);
 const plain=structuredClone(bounce);plain.payload.parts=[{mimeType:'text/plain',body:{data:encoded}}];assert.equal(matchingBounce(plain,parameters),null);
});
test('inspect only exact sent receipt and correlated DSN; absence never proves delivery',async()=>{
 let hasBounce=true;const paths=[];
 const request=async(url,o)=>{assert.notEqual(o.method,'POST');paths.push(url.pathname);const p=url.pathname.split('/users/me/').at(-1);return Response.json(p==='profile'?{emailAddress:account}:p==='messages/'+sentId?sent:p==='threads/'+threadId?{id:threadId,messages:hasBounce?[sent,bounce]:[sent]}:p==='messages/'+noticeId?bounce:{});};
 const b=await inspectDelivery({run,node:'delivery',store,account,request});assert.equal(b.status,'bounced');assert.equal(paths.length,4);
 hasBounce=false;const r=await inspectDelivery({run,node:'delivery',store,account,request});assert.equal(r.status,'accepted_unverified');
});
test('reconciliation is audited and never changes accepted workflow or provider effects',async()=>{
 const r=structuredClone(run);let saves=0,audits=0;
 const db={prepare:()=>({run:()=>{audits++}})};
 const args={db,tx:async f=>f(),findDag:async()=>r,saveDag:async()=>{saves++},store,account,actor:'owner',runId:r.id,node:'delivery',request:async(url)=>{const p=url.pathname.split('/users/me/').at(-1);return Response.json(p==='profile'?{emailAddress:account}:p==='messages/'+sentId?sent:p==='threads/'+threadId?{id:threadId,messages:[sent,bounce]}:bounce);}};
 assert.equal((await reconcileDelivery(args)).status,'bounced');assert.equal(r.steps.delivery.status,'succeeded');assert.equal(r.steps.delivery.delivery.status,'bounced');
 assert.equal((await reconcileDelivery(args)).status,'bounced');assert.equal(saves,1);assert.equal(audits,1);
});

test('contradictory singleton headers cannot establish a permanent bounce',()=>{
 for(const [name,value] of [['From','other@example.invalid'],['Return-Path','<outside@example.invalid>'],['Auto-Submitted','no'],['Content-Type','text/plain']]){
  const ambiguous=structuredClone(bounce);
  ambiguous.payload.headers.push({name,value});
  assert.equal(matchingBounce(ambiguous,parameters),null,name);
 }
});

test('ambiguous sent metadata fails closed before reading a candidate notice',async()=>{
 const ambiguous=structuredClone(sent);
 ambiguous.payload.headers.push({name:'To',value:'another@example.invalid'});
 let calls=0;
 await assert.rejects(inspectDelivery({run,node:'delivery',store,account,request:async(url)=>{
  calls++;
  return Response.json(url.pathname.endsWith('/profile')?{emailAddress:account}:ambiguous);
 }}),/could not be correlated/);
 assert.equal(calls,2);
});

test('recipient acknowledgement binds exact accepted receipt, is audited and idempotent, cannot override bounce',async()=>{
 const r=structuredClone(run);let saves=0,audits=0;
 const args={db:{prepare:()=>({run:()=>{audits++}})},tx:async f=>f(),findDag:async()=>r,saveDag:async()=>{saves++},actor:'owner',runId:r.id,node:'delivery',receipt:sentId,confirmed:true};
 await assert.rejects(confirmRecipientReceipt({...args,confirmed:false}));
 await assert.rejects(confirmRecipientReceipt({...args,receipt:'ffffffffffff'}));
 const evidence=await confirmRecipientReceipt(args);assert.equal(evidence.source,'operator_attestation');assert.equal(evidence.receipt,sentId);
 assert.equal(r.steps.delivery.status,'succeeded');assert.equal(r.steps.delivery.recipientConfirmation.receipt,sentId);
 assert.deepEqual(await confirmRecipientReceipt(args),evidence);assert.equal(saves,1);assert.equal(audits,1);
 r.steps.delivery.delivery={status:'bounced'};await assert.rejects(confirmRecipientReceipt(args));
});

test('exact message in authorized same-account inbox confirms receipt; SENT alone or cross-account INBOX does not',async()=>{
 const r=structuredClone(run);r.graph.nodes[0].target=account;
 const mail=structuredClone(sent);mail.payload.headers.find(x=>x.name==='To').value=account;mail.labelIds=['SENT','INBOX'];
 const request=async(url)=>{const p=url.pathname.split('/users/me/').at(-1);return Response.json(p==='profile'?{emailAddress:account}:p==='messages/'+sentId?mail:{id:threadId,messages:[mail]});};
 assert.equal((await inspectDelivery({run:r,node:'delivery',store,account,request})).status,'recipient_inbox_confirmed');
 mail.labelIds=['SENT'];assert.equal((await inspectDelivery({run:r,node:'delivery',store,account,request})).status,'accepted_unverified');
 mail.labelIds=['SENT','INBOX'];mail.payload.headers.find(x=>x.name==='To').value=recipient;
 assert.equal((await inspectDelivery({run,node:'delivery',store,account,request})).status,'accepted_unverified');
});
