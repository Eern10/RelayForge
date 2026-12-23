import {createHash} from 'node:crypto';
import {audit} from './governance.mjs';

export function operationalLog(event,run,kind){
  if(!process.env.RELAY_STRUCTURED_LOGS)return;
  console.info(JSON.stringify({at:Date.now(),event,
    ...(typeof run==='string'&&/^[a-f0-9-]{36}$/.test(run)?{run}:{}),kind}));
}
export function readiness({storage,leader,workers,waiting,stopping}){
  const reasons=[];
  if(!storage)reasons.push('storage');
  if(!leader)reasons.push('coordinator');
  if(waiting && !workers)reasons.push('worker capacity');
  if(stopping)reasons.push('draining');
  return {ready:!reasons.length,reasons};
}
export async function cancel({db,findDag,saveDag},id,actor,now){
  const run=await findDag(id);
  if(!run||!['queued','waiting_worker','waiting_mail','retry_wait','waiting_review','waiting_approval','authorized'].includes(run.status))
    throw Error('Cannot cancel a completed, reserved or uncertain delivery.');
  const node=run.job?.node||run.review?.node||Object.keys(run.steps).find(k=>run.steps[k].status===run.status)||'workflow';
  if(run.steps[node])run.steps[node].status='cancelled';
  await db.prepare('DELETE FROM leases WHERE id=?').run(id);
  delete run.job;delete run.review;
  run.status='cancelled';
  run.events.push({at:now,kind:'cancelled',message:'Stopped by operator. Prior effects retained.',node,type:'control',attempt:0});
  await saveDag(run);await audit(db,actor,'run.cancel',id);
  return {id,status:run.status};
}
// Explicitly exclude idempotency targets and any workflow involving external effects.
export async function retention(db,days,now,apply=false,expected){
  if(!Number.isSafeInteger(days)||days<7||days>3650)throw Error('Choose 7–3650 days.');
  const rows=await db.prepare(`SELECT id,state FROM dag_runs WHERE created<?
    AND json_extract(state,'$.status') IN ('succeeded','failed','cancelled')
    AND NOT EXISTS (SELECT 1 FROM deliveries WHERE run=dag_runs.id)
    AND NOT EXISTS (SELECT 1 FROM rf_effects WHERE run=dag_runs.id)
    ORDER BY created,id LIMIT 500`).all(now-days*86400000);
  const eligible=rows.filter(row=>!JSON.parse(row.state).graph.nodes.some(n=>['gmail','slack','sheets'].includes(n.type)));
  const batch=createHash('sha256').update(JSON.stringify([days,eligible])).digest('hex');
  if(apply && batch!==expected)throw Error('Cleanup changed. Preview the batch again.');
  if(apply)for(const row of eligible)await db.prepare('DELETE FROM dag_runs WHERE id=? AND state=?').run(row.id,row.state);
  return {batch,eligible:eligible.length,days,applied:apply};
}
