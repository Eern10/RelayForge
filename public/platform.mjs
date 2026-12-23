import {mountConnections} from './connections.mjs';
function add(parent,tag,text,cls){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  if(cls)e.className=cls;
  parent.append(e);return e;
}
const date=at=>at?new Date(at).toLocaleString():'—';
const names={connections:'Connections',admin:'Administration',ops:'Operations',settings:'Settings'};
export async function session(root,api){
  const current=await api('/api/session');
  if(current.paired)return current;
  document.body.classList.add('rf-home-mode');
  const stage=add(root,'section',null,'rf-launch rf-pair');
  const card=add(stage,'section',null,'rf-launch-card');
  add(card,'span','RF','rf-launch-logo');
  add(card,'p','RELAYFORGE / LOCAL ACCESS','rf-launch-kicker');
  add(card,'h1','Approve this browser');
  add(card,'p','In the trusted workspace terminal, run the command below for your own browser. Replace owner with a member alias to grant a narrower role.');
  const cmd=add(card,'pre','Requesting access…','node-preview');
  const info=add(card,'p','','muted');info.setAttribute('role','status');
  const retry=add(card,'button','New request','outline');
  let timer;
  async function request(){
    clearInterval(timer);retry.disabled=true;
    try{
      const {id}=await api('/api/pair','POST',{});
      cmd.textContent='npm run pair -- '+id+' owner';
      info.textContent='Waiting for approval · expires in five minutes';
      const until=Date.now()+300000;
      timer=setInterval(async()=>{
        if(Date.now()>until){clearInterval(timer);info.textContent='Request expired. Request a new code.';return}
        try{if((await api('/api/session')).paired){clearInterval(timer);location.reload()}}
        catch{info.textContent='Coordinator unavailable. Retrying…'}
      },2000);
    }catch(e){info.textContent=e.message}finally{retry.disabled=false}
  }
  retry.onclick=request;await request();return null;
}

export async function platform(root,view,user,api,navigate){
  const area=add(root,'section',null,'rf-platform');
  const bar=add(area,'div',null,'rf-pagebar');
  add(bar,'h1',names[view],'title');
  add(bar,'span',user.name+' · '+user.role,'tag');
  const status=add(area,'p','Loading workspace…','muted');
  status.setAttribute('role','status');
  function action(target,label,fn,cls='outline'){
    const b=add(target,'button',label,cls);b.type='button';
    b.onclick=async()=>{
      b.disabled=true;status.textContent='Working…';
      try{status.textContent=await fn()||'Ready';}
      catch(e){status.textContent=e.message;status.className='danger-text'}
      finally{b.disabled=false}
    };
    return b;
  }
  action(bar,'Refresh',()=>navigate(view));
  const panel=(title,desc)=>{
    const p=add(area,'section',null,'panel');
    add(p,'h2',title);if(desc)add(p,'p',desc,'muted');return p;
  };
  const grid=(p,entries)=>{
    const g=add(p,'div',null,'rf-kpis');
    for(const [key,value] of entries){
      const metric=add(g,'div',null,'metric');
      add(metric,'span',key);add(metric,'strong',value);
    }
  };
  function table(p,cols,rows){
    if(!rows.length){add(p,'p','No records in this view.','muted');return}
    const table=add(add(p,'div',null,'table-wrap'),'table');
    const head=add(add(table,'thead'),'tr');
    for(const c of cols)add(head,'th',c);
    const body=add(table,'tbody');
    for(const row of rows){
      const tr=add(body,'tr');
      for(const value of row)add(tr,'td',value??'—');
    }
  }
  const owner=user.role==='owner';
  try{
    if(view==='connections'){
      if(owner)mountConnections(area);
      else add(area,'p','Only the workspace owner manages credentials.');
    }
    if(view==='admin'){
      if(!owner){status.textContent='Only the workspace owner can administer access.';return}
      const data=await api('/api/admin');
      const members=panel('Workspace members','The local terminal pairs browsers. Changing a role ends that member’s current sessions.');
      table(members,['Member','Role'],data.members.map(m=>[m.name,m.role]));
      if(user.managed){
        const controls=add(members,'div',null,'controls');
        const field=add(controls,'input');field.placeholder='Member alias';field.setAttribute('aria-label','Member alias');field.maxLength=32;
        const role=add(controls,'select');role.setAttribute('aria-label','Workspace role');
        for(const v of ['viewer','editor','disabled'])add(role,'option',v).value=v;
        action(controls,'Apply role',async()=>{
          if(!confirm('Set '+field.value+' to '+role.value+' and end their existing sessions?'))return 'No changes made.';
          await api('/api/admin/member','POST',{name:field.value,role:role.value});await navigate(view);
        },'primary');
      }else add(members,'p','This profile does not use local browser pairing.');
      const audit=panel('Audit trail','Latest 60 recorded changes · '+data.workspace);
      table(audit,['When','Actor','Action','Reference'],data.events.map(e=>[date(e.at),e.actor,e.action,e.subject]));
    }
    if(view==='ops'){
      const {stats:s,monitor:m,evidence,waiting}=await api('/api/operations');
      const overview=panel('Execution outcomes','Latest '+s.sample+' graph runs · duplicate admissions prevented since audit began');
      grid(overview,[['Completed',s.succeeded],['Failed',s.failed],['Recovered',s.recovered],['Cancelled',s.cancelled],['Uncertain',s.uncertain],['Duplicate admissions stopped',s.duplicates],['Mean approval',s.approvals?(s.meanApprovalMs/1000).toFixed(1)+' s':'No samples'],['Workers',m.workers.length]]);
      add(overview,'p',m.alerts.join(' · ')||'No current monitor alerts.');
      const rates=s.rates;
      if(rates){
        const ratePanel=panel('Reliability metrics','Based on persisted execution history, not a simulated dashboard. Success excludes pending/uncertain runs; recovery measures closed success/failure runs that retried or failed over.');
        const pct=v=>v==null?'No samples':v.toFixed(1)+'%';
        const duration=v=>v==null?'No samples':(v/1000).toFixed(2)+' s';
        grid(ratePanel,[['Completion success',pct(rates.successRate)],['Recovered after retry',pct(rates.recoveryRate)],
          ['P95 execution duration',duration(rates.p95ExecutionMs)],['P95 approval wait',duration(rates.p95ApprovalMs)]]);
        add(ratePanel,'p',rates.closedRuns+' closed runs · '+rates.recoveryEligible+' eligible recovery outcomes · '+rates.executionSamples+' duration samples · '+s.approvals+' approval samples','muted');
        add(ratePanel,'p','Duration ends at the last recorded event and includes approval wait. External exactly-once delivery is not guaranteed. Model cost is unavailable.','muted');
      }

      add(overview,'p','Model attempts · '+(Object.entries(s.modelAttempts).map(([k,v])=>k+' '+v).join(' · ')||'none')+' · Cost unavailable','muted');
      action(overview,'Live monitor',()=>navigate('monitor'));
      const advice=panel('Evidence and recommendations','Read-only guidance from persisted events. Review the trace before taking action.');
      table(advice,['Run','Source','Event','Time','Recommendation'],evidence.map(e=>[e.id.slice(0,8),e.kind,(e.node||'—')+' · '+(e.event||e.status),date(e.at),e.advice]));
      const queue=panel('Pending work','Cancellation fences a worker result. It cannot undo a completed action.');
      if(!waiting.length)add(queue,'p','No waiting runs in this sample.');
      for(const r of waiting){
        const row=add(queue,'div',null,'rf-queue');
        add(row,'code',r.id);add(row,'span',r.status+' · '+Math.floor(r.age/1000)+'s');
        if(owner)action(row,'Cancel run',async()=>{
          if(!confirm('Stop '+r.id+'? Previous actions will remain.'))return 'No changes made.';
          await api('/api/dag/run/'+r.id+'/cancel','POST',{confirm:true});await navigate(view);
        });
      }
      if(owner){
        const ledger=panel('Delivery ledger','One reservation per run and write node. Uncertain deliveries require operator reconciliation.');
        const effects=await api('/api/ledger');
        table(ledger,['Run','Node','Outcome','Updated'],effects.map(e=>[e.run.slice(0,8),e.node,e.status,date(e.updated)]));
      }
    }
    if(view==='settings'){
      const [instance,dag]=await Promise.all([api('/api/instance'),api('/api/dag')]);
      const id=panel('Instance settings',user.workspace);
      grid(id,[['Version',instance.version],['Environment',instance.environment],['Storage',instance.mode],['Access',user.managed?'Local sessions':'Operator']]);
      table(id,['Provider','Execution','Compatible workers'],instance.models.map(p=>[p.name,p.synthetic?'Test only':'Local model',p.workers]));
      if(user.managed)action(id,'Sign out',async()=>{await api('/api/logout','POST',{});location.reload()});
      const versions=panel('Workflow releases','Draft v'+dag.version+' · '+(dag.published?'Webhook v'+dag.published:'Webhook disabled')+' · schedules keep their pinned version.');
      const row=add(versions,'div',null,'controls'),select=add(row,'select');
      select.setAttribute('aria-label','Compare version');
      for(const v of dag.history)add(select,'option','v'+v.id+' · '+date(v.created)).value=v.id;
      const output=add(versions,'div');
      action(row,'Compare with draft',async()=>{
        const result=await api('/api/dag/diff/'+select.value);
        output.replaceChildren();
        table(output,['Group','ID','Change','Fields'],result.changes.map(c=>[c.group,c.id,c.kind,c.fields?.join(', ')]));
        return result.changes.length?'Comparison ready.':'Versions are identical.';
      });
      if(owner){
        for(const [name,op] of [['Restore as draft','restore-draft'],['Publish draft','promote'],['Roll back webhook','rollback']]){
          action(row,name,async()=>{
            const target=op==='promote'?dag.version:Number(select.value);
            if(!confirm(name+' v'+target+'? Existing run snapshots stay unchanged.'))return 'No changes made.';
            await api('/api/admin/release','POST',{target,base:dag.version,published:dag.published,action:op,confirm:true});
            await navigate(view);
          });
        }
        const retain=panel('History retention','Manual batches only. Excludes active runs, provider workflows and idempotency targets. Back up before removing history.');
        const controls=add(retain,'div',null,'controls'),days=add(controls,'input');
        days.type='number';days.min=7;days.max=3650;days.value=90;days.setAttribute('aria-label','Retention days');
        const result=add(retain,'p','No cleanup scheduled.');
        action(controls,'Preview cleanup',async()=>{
          const period=Number(days.value);
          const preview=await api('/api/admin/retention','POST',{days:period});
          result.textContent=preview.eligible+' eligible runs older than '+period+' days in the next batch.';
          if(preview.eligible)action(result,'Remove eligible runs',async()=>{
            if(!confirm('Permanently remove eligible runs older than '+period+' days?'))return 'No changes made.';
            const data=await api('/api/admin/retention','POST',{days:period,confirm:true,batch:preview.batch});
            result.textContent=data.eligible+' runs removed.';
          });
        });
        const backup=panel('Private backups','Run in the trusted local terminal. Keep the original vault key separately.');
        add(backup,'pre','npm run backup','node-preview');
      }
    }
    status.textContent='Updated '+new Date().toLocaleTimeString();
  }catch(e){status.textContent=e.message;status.className='danger-text'}
}
