// Derived solely from persisted run events. Never return messages, task data or recipients here.
export function summarize(runs,duplicates,now=Date.now()){
  const stats={sample:runs.length,succeeded:0,failed:0,recovered:0,cancelled:0,uncertain:0,duplicates,
    approvals:0,meanApprovalMs:null,modelAttempts:{},cost:null};
  const evidence=[],latencies=[],waiting=[];
  for(const r of runs){
    const events=r.events||[];
    if(['failed','succeeded','cancelled','uncertain'].includes(r.status))stats[r.status]++;
    const recovery=events.find(e=>e.kind==='failover'||e.kind==='retry');
    if(recovery && r.status==='succeeded')stats.recovered++;
    const starts=new Map();
    for(const e of events){
      if(e.kind==='claimed' && e.type==='agent'){
        const name=['apple','deterministic-test'].includes(e.provider)?e.provider:'legacy';
        stats.modelAttempts[name]=(stats.modelAttempts[name]||0)+1;
      }
      if(['review','waiting'].includes(e.kind))starts.set(e.node,e.at);
      if(starts.has(e.node)&&['succeeded','authorized','failed'].includes(e.kind)){
        if(e.kind!=='failed')latencies.push(Math.max(0,e.at-starts.get(e.node)));
        starts.delete(e.node);
      }
    }
    const labels=[];
    if(r.source==='canary')labels.push('Canary');
    if(events.some(e=>e.type==='mock'||e.type==='effect'))labels.push('Simulation');
    if(events.some(e=>e.provider==='deterministic-test'))labels.push('Test provider');
    if(events.some(e=>e.provider==='apple'&&e.kind==='claimed'))labels.push('Apple attempt');
    if(events.some(e=>['gmail','slack','sheets'].includes(e.type)&&e.kind==='dispatching'))labels.push('Provider dispatch');
    const id=r.id,kind=labels.join(' · ')||'Workflow';
    if(['queued','waiting_worker','waiting_review','waiting_approval','retry_wait','authorized'].includes(r.status))
      waiting.push({id,status:r.status,kind,age:Math.max(0,now-r.created)});
    const last=events.at(-1);
    const advice=r.status==='uncertain'?'Reconcile the provider receipt before any further action.':
      r.status==='failed'?'Inspect the failed step and its input before starting another run.':
      r.status==='waiting_worker'?'Compare the required capability with connected workers.':
      r.status==='waiting_review'?'Review the exact action in the terminal.':
      r.status==='waiting_approval'?'Review this simulated effect in Mission control.':
      recovery?.kind==='failover'?'Check primary worker availability and the reserve trace.':
      recovery?'Inspect the retry event for a transient failure.':null;
    if(advice){
      const event=r.status==='succeeded'?recovery:last;
      evidence.push({id,kind,status:r.status,node:event?.node,event:event?.kind,at:event?.at,advice});
    }
  }
  stats.approvals=latencies.length;
  if(latencies.length)stats.meanApprovalMs=Math.round(latencies.reduce((a,b)=>a+b,0)/latencies.length);
  return {stats,evidence,waiting};
}
