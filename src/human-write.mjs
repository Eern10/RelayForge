// An explicit review of one exact, immediately downstream Gmail action.
// A generic approval never authorizes a provider effect without this proof.
import {createHash} from 'node:crypto';
import {decideDag,stepDag} from '../public/dag.mjs';
import {decideWrite} from './outbox.mjs';
export function humanGmailReview(run,binding) {
  if(!binding||run?.mail||!['waiting_approval','waiting_review'].includes(run?.status))return null;
  const pendingWrite=run.status==='waiting_review';
  const human=run.graph.nodes.find(n=>n.type==='approval'&&(pendingWrite?run.steps[n.id]?.status==='succeeded'&&run.graph.edges.some(e=>e.from===n.id&&e.to===run.review?.node):run.steps[n.id]?.status==='waiting_approval'));
  if(!human)return null;
  const edges=run.graph.edges.filter(e=>e.from===human.id);
  if(edges.length!==1||edges[0].when!=='always')return null;
  const node=run.graph.nodes.find(n=>n.id===edges[0].to);
  if(node?.type!=='gmail'||node.attachment||node.requireAttachment||run.graph.edges.filter(e=>e.to===node.id).length!==1)return null;
  const next=pendingWrite?run:stepDag(decideDag(run,true));
  if(next.status!=='waiting_review'||next.review?.node!==node.id||next.review.action.type!=='gmail')return null;
  const action=next.review.action;
  const proof=createHash('sha256').update(JSON.stringify([run.id,run.version,run.status,human.id,node.id,action,binding])).digest('hex');
  return {node:node.id,action,proof,binding:binding.slice(0,8),pendingWrite};
}
export function approveHumanGmail(run,proof,binding,now=Date.now()){
  const review=humanGmailReview(run,binding);
  if(!review||typeof proof!=='string'||proof!==review.proof)throw Error('Gmail preview changed or is not eligible; review again.');
  const next=review.pendingWrite?structuredClone(run):stepDag(decideDag(run,true,now),now);
  if(next.review?.node!==review.node||JSON.stringify(next.review.action)!==JSON.stringify(review.action))throw Error('Exact reviewed payload changed.');
  return decideWrite(next,'approve',binding,now);
}
