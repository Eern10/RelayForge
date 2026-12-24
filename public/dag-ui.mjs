import {mountConnections} from './connections.mjs';
import { teamWorkflow, advancedTeamWorkflow, planWorkflow } from './team.mjs';
import { writes, DAG_TYPES, WATCH_DAG, DEFAULT_DAG, validateDag, previewNode, AGENT_ROUTES, agentRoute } from './dag.mjs';

// A successful workflow step alone cannot establish recipient delivery.
export function gmailDeliveryState(step) {
  if (step.delivery?.status === 'bounced') return 'bounced';
  if (typeof step.receipt !== 'string' || !step.receipt.trim()) return 'missing';
  if (step.delivery?.status === 'recipient_inbox_confirmed') return 'inbox';
  if (step.recipientConfirmation?.receipt === step.receipt) return 'operator';
  return 'unverified';
}

const aliases = {
  summary: 'Worker pool',
  gmail: 'Gmail · review',
  slack: 'Slack · review',
  sheets: 'Sheets · review',
  github: 'GitHub API',
  npm: 'npm registry',
  agent: 'Read-only model',
  trigger: 'Wanda / orchestrator',
  route: 'Stark / analyst',
  transform: 'Stark / analyst',
  merge: 'Wanda / orchestrator',
  mock: 'Banner / recovery',
  approval: 'Human operator · explicit decision',
  mail_intake: 'Gmail · scoped read and analysis',
  effect: 'Vision / checkpoint',
};
const connectorMarks={
  gmail:{name:'Gmail',body:'<rect x="3" y="5" width="26" height="22" rx="3" fill="#fff"/><path d="M5 9v16" stroke="#4285f4" stroke-width="5"/><path d="M27 9v16" stroke="#34a853" stroke-width="5"/><path d="M5 9l11 8 11-8" fill="none" stroke="#ea4335" stroke-width="5" stroke-linejoin="round"/><path d="M5 9l-1-1" stroke="#c5221f" stroke-width="4"/><path d="M27 9l1-1" stroke="#fbbc04" stroke-width="4"/>'},
  slack:{name:'Slack',body:'<g fill="#36c5f0"><path d="M13 3a3 3 0 0 0 0 6h3V6a3 3 0 0 0-3-3z"/><rect x="3" y="10" width="13" height="6" rx="3"/></g><g fill="#2eb67d"><path d="M29 13a3 3 0 0 0-6 0v3h3a3 3 0 0 0 3-3z"/><rect x="17" y="3" width="6" height="13" rx="3"/></g><g fill="#ecb22e"><path d="M19 29a3 3 0 0 0 0-6h-3v3a3 3 0 0 0 3 3z"/><rect x="16" y="17" width="13" height="6" rx="3"/></g><g fill="#e01e5a"><path d="M3 19a3 3 0 0 0 6 0v-3H6a3 3 0 0 0-3 3z"/><rect x="10" y="17" width="6" height="13" rx="3"/></g>'},
  sheets:{name:'Google Sheets',body:'<path d="M6 2h13l7 7v21H6z" fill="#0f9d58"/><path d="M19 2v7h7" fill="#86d2a2"/><path d="M10 14h12v11H10zM10 18h12m-12 3.5h12M15 14v11m4-11v11" fill="none" stroke="#fff" stroke-width="1.5"/>'},
  github:{name:'GitHub',body:'<path fill="#f4f6f8" d="M16 2a14 14 0 0 0-4.43 27.28c.7.13.96-.3.96-.67v-2.6c-3.89.84-4.71-1.65-4.71-1.65-.64-1.61-1.56-2.04-1.56-2.04-1.27-.87.1-.85.1-.85 1.41.1 2.15 1.45 2.15 1.45 1.25 2.14 3.29 1.52 4.1 1.16.13-.91.49-1.52.89-1.87-3.1-.35-6.36-1.55-6.36-6.91 0-1.53.55-2.78 1.44-3.76-.14-.35-.63-1.78.14-3.7 0 0 1.17-.38 3.85 1.44a13.37 13.37 0 0 1 7 0c2.67-1.82 3.84-1.44 3.84-1.44.77 1.92.29 3.35.15 3.7.89.98 1.44 2.23 1.44 3.76 0 5.38-3.27 6.56-6.38 6.9.5.43.94 1.28.94 2.59v3.82c0 .37.25.81.96.67A14 14 0 0 0 16 2z"/>'},
  npm:{name:'npm',body:'<rect x="2" y="8" width="28" height="16" rx="1" fill="#cb3837"/><path d="M6 11h20v10h-4v-7h-3v7h-3v-7h-3v7H9v-7H6z" fill="#fff"/>'}
};
connectorMarks.mail_intake=connectorMarks.gmail;
function humanMark(){
 const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('aria-hidden','true');svg.classList.add('human-mark');
 svg.innerHTML='<circle cx="12.5" cy="10" r="4.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M4.5 23v-2.2c0-4.3 3.9-6.4 8-6.4 3.8 0 6.7 1.7 7.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M23.2 16.1l5.3 2.2v4.4c0 3.2-3.1 5.2-5.3 6.4-2.3-1.2-5.4-3.2-5.4-6.4v-4.4z" stroke="currentColor" fill="none" stroke-width="1.5" stroke-linejoin="round"/><path d="M20.6 22.4l1.8 1.8 3.4-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
 return svg;
}
function connectorMark(type){
  const brand=connectorMarks[type];if(!brand)return null;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('aria-hidden','true');
  svg.setAttribute('data-service-logo',type);svg.innerHTML=brand.body;return svg;
}
const el = (p, tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  p.append(n);
  return n;
};
async function api(path, data, key) {
  const r = await fetch(
      path,
      data === undefined
        ? {}
        : { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? {'Idempotency-Key':key} : {}) }, body: JSON.stringify(data) },
    ),
    v = await r.json();
  if (!r.ok) throw Error(v.error || 'Request failed');
  return v;
}
export async function mountDag(content) {
  const root = el(content, 'section', undefined, 'dag-workspace'),
    status = el(root, 'div', 'Loading workspace…', 'muted');
  let model = await api('/api/dag');
  if (!root.isConnected) return;
  status.remove();
  let base = model.version,
    graph = structuredClone(model.graph),
    selected = graph.nodes[0]?.id,
    selectedRun = model.runs[0]?.id,
    dirty = false,
    zoom = 0.72,
    priority = 'urgent',
    timeout = true,
    board,
    svg,
    inspector,
    runpanel,
    saveButton,
    runButton,
    notice,
    scaleLabel,
    dependencyDock,
    canvasTitle,
    flowLabel, graphMeta, approvalDock;
  let previewMotion = true;
  let showPreview = true;
  let previewModeButton, executionModeButton, motionToggle;
  const edgeViews = new Map();
  let dependencyAgent;
  const capabilityOffsets=new Map();
  const error = (e) => {
    notice.textContent = e.message || String(e);
    notice.classList.add('danger-text');
  };
  const control = (parent, label, fn, cls) => {
    const b = el(parent, 'button', label, cls);
    b.type = 'button';
    b.onclick = async () => {
      try {
        notice.textContent = '';
        notice.classList.remove('danger-text');
        await fn();
        if (!notice.textContent) updateToolbar();
      } catch (e) {
        error(e);
      }
    };
    return b;
  };
  const dropdown = (p, items, label) => {
    const s = el(p, 'select');
    s.setAttribute('aria-label', label);
    for (const [value, name] of items) {
      const o = el(s, 'option', name);
      o.value = value;
    }
    return s;
  };
  const markDirty = () => {
    dirty = true;
    if(approvalDock)approvalDock.hidden=true;
    showPreview = true;
    updateToolbar();
    if (board && svg) {
      for(const card of board.querySelectorAll('.dag-node')){
        const hadStatus=Array.from(card.classList).some(c=>c.startsWith('state-'));
        if(hadStatus){
          for(const c of Array.from(card.classList))if(c.startsWith('state-'))card.classList.remove(c);
          const n=graph.nodes.find(v=>v.id===card.dataset.nodeId);
          const detail=card.querySelector('.dag-node-text small');
          if(n&&detail){detail.textContent=n.type==='agent'?agentRoute(n)+' · ready':connectorMarks[n.type]?(n.label||DAG_TYPES[n.type].title):aliases[n.type];detail.removeAttribute('title');}
        }
      }
      edges();
    }
  };
  function updateToolbar() {
    if(graphMeta)graphMeta.textContent=graph.nodes.length+' nodes · '+graph.edges.length+' connections · v'+base;
    if (saveButton) saveButton.disabled = !dirty;
    if (runButton) runButton.disabled = dirty;
    if (notice && !notice.classList.contains('danger-text'))
      notice.textContent = dirty
        ? 'Unsaved changes · save before running'
        : 'Saved · live connectors run on execution';
  }
  function matchingRun(){ return dirty ? undefined : model.runs.find(r=>r.id===selectedRun && r.version===base); }
  function activeRun(){ return showPreview ? undefined : matchingRun(); }
  function edges() {
    const run=activeRun();
    const playing=!run&&previewMotion;
    if(flowLabel)flowLabel.textContent=run?'Execution · recorded status':playing?'Preview flow · not execution':'Preview paused';
    if(previewModeButton)previewModeButton.setAttribute('aria-pressed',String(!run));
    if(executionModeButton){
      executionModeButton.disabled=!matchingRun();
      executionModeButton.setAttribute('aria-pressed',String(!!run));
    }
    if(motionToggle)motionToggle.disabled=!!run;
    board.classList.toggle('dag-preview-motion',playing);
    board.classList.toggle('dag-execution-mode',!!run);
    const ns='http://www.w3.org/2000/svg', map=new Map(graph.nodes.map(n=>[n.id,n]));
    const keep=new Set();
    const shape=(tag,cls,parent)=>{
      const v=document.createElementNS(ns,tag);v.setAttribute('class',cls);parent.append(v);return v;
    };
    for(const e of graph.edges){
      const a=map.get(e.from), b=map.get(e.to);
      if(!a||!b)continue;
      keep.add(e.id);
      const ax=a.x+142, ay=a.y+36, bx=b.x, by=b.y+36, dx=Math.max(36,Math.abs(bx-ax)*.45);
      const d='M '+ax+' '+ay+' C '+(ax+dx)+' '+ay+' '+(bx-dx)+' '+by+' '+bx+' '+by;
      let v=edgeViews.get(e.id);
      if(!v){
        const g=shape('g','dag-edge-group',svg);
        const path=shape('path','dag-edge',g);
        const ports=[shape('circle','dag-port',g),shape('circle','dag-port',g)];
        const label=shape('text','dag-edge-label',g);
        v={g,path,ports,label,pulse:null};edgeViews.set(e.id,v);
      }
      const before=run?.steps[a.id]?.status, after=run?.steps[b.id]?.status;
      let state='';
      if(before==='skipped'||after==='skipped'||(before==='succeeded'&&e.when!=='always'&&e.when!==String(run?.steps[a.id]?.output?.condition)))state='edge-skipped';
      else if(before==='succeeded'&&after==='succeeded')state='edge-completed';
      else if(before==='succeeded'&&['running','running_worker'].includes(after))state='edge-active';
      else if(before==='succeeded'&&['waiting_worker','waiting_mail','retry_wait','waiting_approval','waiting_review','uncertain'].includes(after))state='edge-waiting';
      else if(before==='succeeded'&&after==='failed')state='edge-failed';
      const branch=e.when==='always'?'':' branch-'+e.when;
      v.path.setAttribute('class','dag-edge'+branch+(state?' '+state:''));
      v.path.setAttribute('d',d);
      if(playing||state==='edge-active'){
        if(!v.pulse){v.pulse=shape('path','dag-flow-preview',v.g);}
        v.pulse.setAttribute('class',(playing?'dag-flow-preview':'dag-flow-execution')+branch);
        v.pulse.setAttribute('d',d);
      }else if(v.pulse){v.pulse.remove();v.pulse=null;}
      for(const [i,[x,y]] of [[ax,ay],[bx,by]].entries()){
        v.ports[i].setAttribute('cx',x);v.ports[i].setAttribute('cy',y);v.ports[i].setAttribute('r','3.5');
      }
      v.label.setAttribute('x',(ax+bx)/2);v.label.setAttribute('y',(ay+by)/2-9);
      v.label.textContent=e.when==='always'?'':e.when.toUpperCase();
      // Retain SVG elements while dragging, so a signal never resets its phase.
      v.g.append(v.label,...v.ports);
    }
    for(const [id,v] of edgeViews)if(!keep.has(id)){v.g.remove();edgeViews.delete(id);}
  }
  function boardSize() {
    const w = Math.max(960, ...graph.nodes.map((n) => n.x + 166)),
      h = Math.max(510, ...graph.nodes.map((n) => n.y + 110));
    board.style.width = w + 'px';
    board.style.height = h + 'px';
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    board.style.zoom = String(zoom);
    scaleLabel.textContent = Math.round(zoom * 100) + '%';
  }
  function paint() {
    board.querySelectorAll('.dag-node').forEach((n) => n.remove());
    boardSize();
    const run = activeRun();
    if(graphMeta)graphMeta.textContent=graph.nodes.length+' nodes · '+graph.edges.length+' connections · v'+base;
    const advanced=graph.nodes.some(n=>n.id==='diagnose'&&n.type==='agent')&&graph.nodes.some(n=>n.id==='merge'&&n.type==='merge');
    const support=graph.nodes.some(n=>n.id==='triage'&&n.type==='agent')&&graph.nodes.some(n=>n.id==='condition'&&n.type==='route');
    if(canvasTitle)canvasTitle.textContent=advanced?'Advanced incident review':support?'Customer support routing':'Workflow canvas';
    for (const n of graph.nodes) {
      const def = DAG_TYPES[n.type],
        s = run?.graph.nodes.some((v) => v.id === n.id && v.type === n.type)
          ? run.steps[n.id]?.status
          : undefined;
      const card = el(
        board,
        'button',
        undefined,
        'dag-node dag-' + n.type + (selected === n.id ? ' picked' : '') + (s ? ' state-' + s : ''),
      );
      card.type = 'button';
      card.dataset.nodeId=n.id;
      card.style.left = n.x + 'px';
      card.style.top = n.y + 'px';
      card.setAttribute('aria-label', (n.label || def.title) + ', ' + def.description);
      card.setAttribute('aria-pressed', String(selected === n.id));
      const icon=el(card,'span',def.icon,'dag-icon');
      // A node's portrait identifies its configured role, not the worker that happened to execute it.
      // Reserve execution is reported separately so a failover never changes the node's identity.
      const portraitNames={agent:agentRoute(n),trigger:'Wanda',route:'Stark',transform:'Stark',merge:'Wanda',mock:'Banner',effect:'Vision',summary:'Stark'};
      const brand=connectorMark(n.type);
      if(n.type==='approval'){icon.replaceChildren(humanMark());icon.title='Human operator';}
      else if(brand){icon.replaceChildren(brand);icon.classList.add('dag-brand-icon');icon.title=connectorMarks[n.type].name;}
      else if(support&&n.type!=='agent'){icon.textContent=({trigger:'↯',transform:'{ }',route:'⑂',slack:'#',gmail:'✉'})[n.type]||def.icon;}
      else if(portraitNames[n.type]&&typeof window.relayForgePortrait==='function'){
        icon.replaceChildren(window.relayForgePortrait(portraitNames[n.type],30));icon.classList.add('dag-character-icon');
        icon.dataset.agentIdentity=portraitNames[n.type];icon.title=portraitNames[n.type]==='Stark'?'Stark (Iron Man)':portraitNames[n.type];
      }
      const body = el(card, 'span', undefined, 'dag-node-text');
      el(body, 'strong', n.type==='mail_intake'?'Gmail intake':n.type==='approval'?(n.label||def.title):connectorMarks[n.type]?.name || n.label || def.title);
      const execution = run?.steps[n.id]?.agent;
      const primary=n.type==='agent'?agentRoute(n):null;
      const executor=primary&&(execution?.completedBy || (run?.job?.node===n.id ? run.job.agent : undefined));
      const state=s?.replaceAll('_',' ');
      const identity=icon.dataset.agentIdentity==='Stark'?'Iron Man':icon.dataset.agentIdentity;
      const detail=n.type==='approval'?(s==='waiting_approval'?'Waiting for you':s==='succeeded'?'Approved by human':s==='failed'?'Declined / blocked':s==='skipped'?'Skipped':'Human decision')
        :primary ? executor&&executor!==primary?'Reserve: '+executor : primary+' · '+(state||'ready')
        :identity&&state ? identity+' · '+state : state || (connectorMarks[n.type] ? (n.label || def.title) : aliases[n.type]);
      const sub=el(body,'small',detail);
      if(primary)sub.title='Configured primary: '+primary+(executor?' · Executed by: '+executor:'')+(state?' · '+state:'');
      if(n.type==='agent'){
        const attachment=el(card,'span',undefined,'dag-agent-ports');
        for (const port of ['MODEL','MEMORY','TOOLS','RESERVE']) el(attachment,'span',port);
      }
      let drag = null;
      card.onpointerdown = (e) => {
        if (e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY, ox: n.x, oy: n.y, moved: false };
        if(n.type==='agent')dependencyAgent=n.id;
        card.setPointerCapture(e.pointerId);
      };
      card.onpointermove = (e) => {
        if (!drag) return;
        const dx = (e.clientX - drag.x) / zoom,
          dy = (e.clientY - drag.y) / zoom;
        if (Math.abs(dx) + Math.abs(dy) < 4 && !drag.moved) return;
        drag.moved = true;
        card.classList.add('dragging');
        n.x = Math.max(0, Math.min(3000, Math.round(drag.ox + dx)));
        n.y = Math.max(0, Math.min(1600, Math.round(drag.oy + dy)));
        card.style.left = n.x + 'px';
        card.style.top = n.y + 'px';
        boardSize();
        markDirty();
        paintDependencies();
      };
      card.onpointerup = () => {
        if (!drag) return;
        const moved = drag.moved;
        drag = null;
        card.classList.remove('dragging');
        selected = n.id;
        if (moved) {
          paint();
          paintInspector();
        } else {
          paint();
          paintInspector();
        }
      };
      card.onpointercancel = () => {
        drag = null;
        card.classList.remove('dragging');
        paint();
        paintInspector();
      };
      card.onkeydown = (e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          n.x = Math.max(
            0,
            Math.min(3000, n.x + (e.key === 'ArrowRight' ? 12 : e.key === 'ArrowLeft' ? -12 : 0)),
          );
          n.y = Math.max(
            0,
            Math.min(1600, n.y + (e.key === 'ArrowDown' ? 12 : e.key === 'ArrowUp' ? -12 : 0)),
          );
          card.style.left = n.x + 'px';
          card.style.top = n.y + 'px';
          boardSize();
          markDirty();
          paintDependencies();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selected = n.id;
          paintInspector();
          board.querySelectorAll('.dag-node').forEach((b) => b.classList.toggle('picked', b === card));
        }
      };
    }
    edges();
  }
  function paintDependencies(){
    if(!dependencyDock)return;
    dependencyDock.replaceChildren();
    board?.querySelector('.dag-in-canvas-deps')?.remove();
    const chosen=graph.nodes.find(x=>x.id===selected);
    if(chosen?.type==='agent')dependencyAgent=chosen.id;
    const n=graph.nodes.find(x=>x.id===dependencyAgent&&x.type==='agent')||graph.nodes.find(x=>x.type==='agent');
    dependencyAgent=n?.id;
    dependencyDock.hidden=!n;
    if(!n)return;
    const head=el(dependencyDock,'div',undefined,'dag-dependency-head');
    el(head,'strong',agentRoute(n)+' · Agent connections');
    el(head,'small','Configured capabilities · not execution order','muted');
    const list=el(dependencyDock,'div',undefined,'dag-dependency-list');
    const run=activeRun(), step=run?.steps[n.id], reserve=AGENT_ROUTES[agentRoute(n)];
    const reserveActive=run?.job?.node===n.id&&run.job.agent===reserve&&['running','running_worker'].includes(step?.status);
    const reserveCompleted=step?.status==='succeeded'&&step.agent?.completedBy===reserve;
    const entries=[
      ['MODEL',n.provider==='deterministic-test'?'Deterministic test · no AI':'Apple Intelligence · Mac'],
      ['MEMORY',n.memory?'Last '+n.memory+' agent answers':'Off'],
      ['EVIDENCE TOOL',({upstream:'Upstream values',latest:'Latest value',none:'Priority only'})[n.tool||'upstream']],
      ['RESERVE',AGENT_ROUTES[agentRoute(n)]+' · compatible worker']
    ];
    for(const [label,value] of entries){
       const item=el(list,'div',undefined,'dag-dependency-card');
       el(item,'small',label);el(item,'strong',value);
    }
    // Place connected capability cards inside the canvas only where they won't
    // overlap the persisted graph. No synthetic task or connector is executed.
    const width=580, top=n.y+91, boardWidth=parseFloat(board.style.width);
    const left=Math.max(8,Math.min(boardWidth-width-8,n.x+71-width/2));
    // Keep the attachments visible even if another node is dragged into their
    // space: move the card row downward and extend the connecting paths.
    let wireHeight=66;
    const overlap=()=>graph.nodes.some(v=>v.id!==n.id&&v.x<left+width&&v.x+142>left&&v.y<top+wireHeight+80&&v.y+72>top+wireHeight);
    while(overlap()&&wireHeight<1800)wireHeight+=88;
    const needed=top+wireHeight+90;
    if(needed>parseFloat(board.style.height)){
      board.style.height=needed+'px';svg.setAttribute('viewBox','0 0 '+boardWidth+' '+needed);
    }
    if(!overlap()&&left+width<=boardWidth){
      const group=el(board,'div',undefined,'dag-in-canvas-deps');
      group.style.left=left+'px';group.style.top=top+'px';group.style.width=width+'px';
      const lines=document.createElementNS('http://www.w3.org/2000/svg','svg');
      lines.setAttribute('viewBox','0 0 580 '+wireHeight);lines.style.height=wireHeight+'px';
      lines.setAttribute('aria-hidden','true');group.append(lines);
      const base=n.x+71-left, cw=138, ch=74;
      const layoutKey=graph.nodes.map(v=>v.id).join('|')+'::'+n.id;
      let offsets=capabilityOffsets.get(layoutKey);
      if(!offsets){offsets=entries.map(()=>({x:0,y:0}));capabilityOffsets.set(layoutKey,offsets);}
      const getPosition=i=>({x:Math.max(8-left,Math.min(boardWidth-left-cw-8,145*i+offsets[i].x)),y:Math.max(8-top,Math.min(2300-top,wireHeight+offsets[i].y))});
      const paths=entries.map((_,i)=>{
        const d=document.createElementNS('http://www.w3.org/2000/svg','path');
        d.classList.add(i===3?'dag-reserve-wire':'dag-capability-wire');
        if(i===3&&reserveActive)d.classList.add('reserve-active');
        if(i===3&&reserveCompleted)d.classList.add('reserve-completed');
        lines.append(d);return d;
      });
      function extendBoard(){
        const bottom=Math.max(...entries.map((_,i)=>top+getPosition(i).y+ch+10));
        if(bottom>parseFloat(board.style.height)){board.style.height=bottom+'px';svg.setAttribute('viewBox','0 0 '+boardWidth+' '+bottom);}
      }
      function connectCapability(i){
        const {x,y}=getPosition(i), tx=x+cw/2, anchor=base-51+34*i;
        paths[i].setAttribute('d','M '+anchor+' 0 C '+anchor+' '+Math.round(y*.52)+' '+tx+' '+Math.round(y*.48)+' '+tx+' '+y);
      }
      const cards=el(group,'div',undefined,'dag-canvas-capabilities movable-capabilities');
      entries.forEach(([label,value],i)=>{
        const item=el(cards,'div',undefined,'dag-dependency-card');
        const icon=el(item,'span',undefined,'dag-capability-icon cap-'+i);
        if(i===3&&typeof window.relayForgePortrait==='function')icon.append(window.relayForgePortrait(AGENT_ROUTES[agentRoute(n)],42));
        else icon.textContent=['◇','▤','⌘','⇄'][i];
        const info=el(item,'div',undefined,'dag-capability-info');
        const titles=[n.provider==='deterministic-test'?'Deterministic test':'Apple Intelligence','Run context','Evidence tool',AGENT_ROUTES[agentRoute(n)]];
        const subtitles=[n.provider==='deterministic-test'?'TEST · NO AI':'LOCAL MODEL',n.memory?'Last '+n.memory+' answers':'MEMORY OFF',value,reserveActive?'ACTIVE · RECORDED':reserveCompleted?'RECOVERED · RECORDED':'STANDBY'];
        if(i===3&&reserveActive)item.classList.add('reserve-active');
        if(i===3&&reserveCompleted)item.classList.add('reserve-completed');
        el(info,'strong',titles[i]);el(info,'small',subtitles[i]);
        item.title=label+' · '+value+' · Drag to reposition';
        item.tabIndex=0;item.setAttribute('role','group');item.setAttribute('aria-label',titles[i]+' connection, draggable');
        const render=()=>{const pos=getPosition(i);item.style.left=pos.x+'px';item.style.top=pos.y+'px';connectCapability(i);extendBoard();};
        let drag=null;
        item.onpointerdown=e=>{
          if(e.button!==0)return;e.stopPropagation();
          drag={x:e.clientX,y:e.clientY,ox:offsets[i].x,oy:offsets[i].y};
          item.setPointerCapture(e.pointerId);item.classList.add('dragging');
        };
        item.onpointermove=e=>{
          if(!drag)return;
          offsets[i].x=drag.ox+(e.clientX-drag.x)/zoom;
          offsets[i].y=drag.oy+(e.clientY-drag.y)/zoom;render();
        };
        const finish=()=>{drag=null;item.classList.remove('dragging');};
        item.onpointerup=finish;item.onpointercancel=finish;
        item.onkeydown=e=>{
          if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
          e.preventDefault();offsets[i].x+=e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0;
          offsets[i].y+=e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0;render();
        };
        render();
      });
      dependencyDock.hidden=true;
    }
  }
  function paintInspector() {
    paintDependencies();
    inspector.replaceChildren();
    el(inspector, 'div', 'NODE CONFIGURATION', 'eyebrow');
    const n = graph.nodes.find((x) => x.id === selected);
    if (!n) return;
    if(n.type==='agent'){
      const head=el(inspector,'div',undefined,'dag-inspector-agent');
      if(typeof window.relayForgePortrait==='function')head.append(window.relayForgePortrait(agentRoute(n),48));
      const names=el(head,'div');
      el(names,'h2',agentRoute(n));el(names,'small','AI agent · '+(n.label||'Agent task'),'muted');
    }else if(connectorMarks[n.type]){
      const head=el(inspector,'div',undefined,'dag-inspector-brand');
      const mark=el(head,'span',undefined,'dag-brand-icon');mark.append(connectorMark(n.type));
      const names=el(head,'div');el(names,'h2',DAG_TYPES[n.type].title);el(names,'small',connectorMarks[n.type].name,'muted');
    }else el(inspector, 'h2', DAG_TYPES[n.type].title);
    el(inspector, 'p', aliases[n.type], 'tag');
    el(inspector, 'p', DAG_TYPES[n.type].description, 'muted');
    const rename = el(inspector, 'input');
    rename.type = 'text';
    rename.maxLength = 70;
    rename.placeholder = 'Custom node label';
    rename.value = n.label || '';
    rename.setAttribute('aria-label', 'Node label');
    rename.onchange = () => {
      n.label = rename.value.trim();
      markDirty();
      paint();
    };
    if (writes.includes(n.type)) {
      const field = (key, title, example, multi = false) => {
        const label = el(inspector, 'label', title, 'action-field');
        const input = el(label, multi ? 'textarea' : 'input');
        input.value = n[key] || '';
        input.placeholder = example;
        input.maxLength = multi ? 4000 : 254;
        input.oninput = () => {
          n[key] = input.value;
          markDirty();
        };
      };
      if (n.type === 'gmail') {
        field('target', 'Recipient', 'person@example.com');
        field('subject', 'Subject', 'Weekly report');
        const attachmentRow=el(inspector,'div',undefined,'action-field');
        el(attachmentRow,'span',n.requireAttachment?'Required local photo attachment':'Optional local photo attachment');
        const attachmentSelect=dropdown(attachmentRow,[['','No photo']],'Gmail attachment');
        const load=async()=>{
          try{
            const data=await api('/api/mail-attachments');
            if(!attachmentSelect.isConnected)return;
            attachmentSelect.replaceChildren();
            const none=el(attachmentSelect,'option','No photo');none.value='';
            for(const ref of data.attachments){
              const o=el(attachmentSelect,'option',ref.name+' · '+Math.ceil(ref.size/1024)+' KB · '+ref.sha256.slice(0,10));o.value=ref.sha256;
            }
            attachmentSelect.value=n.attachment?.sha256||'';
            attachmentSelect.onchange=()=>{
              const ref=data.attachments.find(a=>a.sha256===attachmentSelect.value);
              if(ref)n.attachment=ref;else delete n.attachment;
              markDirty();
            };
          }catch{attachmentSelect.disabled=true;}
        };
        el(attachmentRow,'small','Import a JPEG or PNG in the local terminal: npm run attachment:import -- /path/to/photo.jpg. Choose the photo here; every send requires approval.','muted');
        const requireLabel=el(attachmentRow,'label',' Require photo for this message','dag-checkbox');
        const requirePhoto=el(requireLabel,'input');requirePhoto.type='checkbox';requirePhoto.checked=n.requireAttachment===true;
        requirePhoto.onchange=()=>{n.requireAttachment=requirePhoto.checked;markDirty();};
        control(attachmentRow,'Refresh attachments',load);
        load();
      } else if (n.type === 'slack') field('target', 'Channel ID', 'C0123456789');
      else {
        field('target', 'Spreadsheet ID', 'ID from the spreadsheet URL');
        field('range', 'Append range', 'Sheet1!A:C');
      }
      if (n.type === 'sheets') field('text', 'Row as JSON', '["Review", 42, true]', true);
      else field('text', 'Message', 'Plain text', true);
      const attach=el(inspector,'label',' Append latest output to '+(n.type==='sheets'?'row':'message'),'dag-checkbox');
      const flag=el(attach,'input');
      flag.type='checkbox';
      flag.checked=n.includeResult===true;
      flag.onchange=()=>{ n.includeResult=flag.checked; markDirty(); };
      el(
        inspector,
        'p',
        'This action pauses for review on every run. Confirm the exact payload in the VS Code terminal.',
        'muted',
      );
    }
    function setting(name, key, choices, fallback, numeric=false) {
      const label = el(inspector, 'label', name, 'action-field');
      const select = dropdown(label, choices, name);
      select.value = n[key] ?? fallback;
      if(n.type==='agent'&&n.agentRelease&&['provider','tool','memory'].includes(key))select.disabled=true;
      select.onchange = () => { n[key] = numeric ? Number(select.value) : select.value; markDirty(); paintDependencies(); };
    }
    if (['github','npm','summary'].includes(n.type))
      setting('Maximum read attempts','maxAttempts',[[1,'1 · no retry'],[2,'2'],[3,'3']],3,true);
    if (['github', 'npm', 'agent'].includes(n.type)) {
      const ai = n.type === 'agent',
        field = ai ? 'task' : 'target';
      const name = ai ? 'Agent instructions' : n.type === 'github' ? 'Owner/repository' : 'Package name';
      el(inspector, 'strong', name);
      const input = el(inspector, ai ? 'textarea' : 'input');
      input.setAttribute('aria-label', name);
      input.value = n[field] || '';
      if(ai&&n.agentRelease)input.disabled=true;
      input.maxLength = ai ? 600 : 214;
      input.oninput = () => {
        n[field] = input.value;
        markDirty();
      };
      if (ai) {
        const refs=model.agentReleases||[],pinned=n.agentRelease;
        const options=[['','Custom agent node'],...refs.map(r=>[r.id+':'+r.revision,r.spec.name+' · r'+r.revision])];
        if(pinned&&!options.some(([v])=>v===pinned.id+':'+pinned.revision))options.push([pinned.id+':'+pinned.revision,'Pinned revision '+pinned.revision]);
        const pin=dropdown(inspector,options,'Published agent revision');
        pin.value=pinned?pinned.id+':'+pinned.revision:'';
        pin.onchange=()=>{const found=refs.find(r=>r.id+':'+r.revision===pin.value);
          if(found){n.agentRelease={id:found.id,revision:found.revision};n.task=found.spec.instructions;n.provider=found.spec.provider;n.tool=found.spec.tool==='provided-evidence'?'upstream':'none';n.memory=0;}
          else delete n.agentRelease;
          markDirty();paint();paintInspector();paintDependencies();
        };
        el(inspector,'small',pinned?'Pinned configuration is read-only. Detach to customize.':'Select a published agent to reuse its exact saved configuration.','muted');
        setting('Model provider','provider',[['apple','Apple Intelligence · Mac'],['deterministic-test','Deterministic test · no AI']],'apple');
        setting('Evidence tool','tool',[['upstream','Upstream values'],['latest','Latest value'],['none','Priority only']],'upstream');
        setting('Run memory','memory',[0,1,2,3,4].map(i=>[i,i ? 'Last '+i+' agent answers' : 'Off']),0,true);
        el(inspector,'small','Memory is separate from tool inputs and limited to completed agents on this run’s active path.','muted');
        const route = dropdown(inspector, Object.entries(AGENT_ROUTES).map(([lead, backup]) => [lead, lead + ' → ' + backup]), 'Primary / reserve agent');
        route.value = agentRoute(n);
        route.onchange = () => { n.agentRole = route.value; markDirty(); paint(); paintDependencies(); };
        el(inspector, 'small', 'Automatic failover uses another compatible worker; one primary attempt and one reserve attempt. No external write permissions.', 'muted');
      }
      if (n.type === 'github') {
        const auth = dropdown(
          inspector,
          [
            ['no', 'Public access'],
            ['yes', 'Worker GitHub token'],
          ],
          'Credential',
        );
        auth.value = n.auth ? 'yes' : 'no';
        auth.onchange = () => {
          n.auth = auth.value === 'yes';
          markDirty();
        };
        el(
          inspector,
          'small',
          'Manage the worker token in Terminal with npm run credential -- set. Never paste a token here.',
        );
      }
    }
    if (n.type === 'route') {
      const label=el(inspector,'label','Match latest output instead of priority','action-field');
      const text=el(label,'input');
      text.placeholder='Contains text · optional';
      text.maxLength=100;
      text.value=n.contains ?? '';
      text.oninput=()=>{if(text.value) n.contains=text.value; else delete n.contains; match.disabled=!!text.value; markDirty();};
      el(inspector, 'strong', 'True when priority is');
      const match = dropdown(
        inspector,
        [
          ['urgent', 'Urgent'],
          ['standard', 'Standard'],
        ],
        'Match priority',
      );
      match.disabled=!!n.contains;
      match.value = n.match ?? 'urgent';
      match.onchange = () => {
        n.match = match.value;
        markDirty();
        paint();
        paintInspector();
      };
    }
    control(inspector, 'Test through this node', () => {
      const result = previewNode(graph, { priority, timeout }, n.id);
      preview.textContent =
        (result.trace.at(-1)?.endsWith('queued')
          ? 'Preview stops before a live task. Run the saved workflow to continue.\n'
          : '') + JSON.stringify({ priority, timeout, ...result }, null, 2);
      preview.hidden = false;
    });
    const preview = el(inspector, 'pre', undefined, 'node-preview');
    preview.hidden = true;
    el(inspector, 'div', 'OUTGOING CONNECTIONS', 'eyebrow');
    for (const e of graph.edges.filter((e) => e.from === n.id)) {
      const row = el(inspector, 'div', undefined, 'dag-connection');
      const dest = graph.nodes.find((x) => x.id === e.to);
      el(
        row,
        'span',
        (e.when === 'always' ? '' : e.when + ': ') + (dest.label || DAG_TYPES[dest.type].title),
      );
      control(
        row,
        '×',
        () => {
          graph.edges = graph.edges.filter((x) => x.id !== e.id);
          markDirty();
          paint();
          paintInspector();
        },
        'danger',
      );
    }
    const candidates = graph.nodes.filter(
      (x) =>
        x.id !== n.id && x.type !== 'trigger' && !graph.edges.some((e) => e.from === n.id && e.to === x.id),
    );
    if (candidates.length) {
      const target = dropdown(
        inspector,
        candidates.map((x) => [x.id, x.label || DAG_TYPES[x.type].title]),
        'Connection target',
      );
      const condition = dropdown(
        inspector,
        n.type === 'route'
          ? [
              ['true', 'True branch'],
              ['false', 'False branch'],
            ]
          : [['always', 'Always']],
        'Connection condition',
      );
      control(inspector, '＋ Connect node', () => {
        graph.edges.push({ id: crypto.randomUUID(), from: n.id, to: target.value, when: condition.value });
        markDirty();
        paint();
        paintInspector();
      });
    }
    const remove = control(
      inspector,
      'Remove node',
      () => {
        graph.nodes = graph.nodes.filter((x) => x.id !== n.id);
        graph.edges = graph.edges.filter((e) => e.from !== n.id && e.to !== n.id);
        selected = graph.nodes[0]?.id;
        markDirty();
        paint();
        paintInspector();
      },
      'danger',
    );
    remove.disabled = n.type === 'trigger';
  }
  function emailOutcome(r){
    const sent=r.graph.nodes.filter(n=>n.type==='gmail'&&r.steps[n.id]?.status==='succeeded');
    if(!sent.length)return '';
    const states = sent.map(n => gmailDeliveryState(r.steps[n.id]));
    if (states.includes('bounced')) return ' · delivery bounced';
    if (states.includes('missing')) return ' · Gmail receipt missing';
    if (states.every(state => state === 'inbox' || state === 'operator')) return ' · delivery confirmed';
    return ' · Gmail accepted; delivery unverified';
  }
  function humanReview(container,r){
    const legacyPending=r.status==='waiting_review'&&r.humanGmailReview?.pendingWrite;
    const n=r.graph.nodes.find(n=>legacyPending?n.id===r.review?.node:r.steps[n.id]?.status==='waiting_approval');if(!n)return;
    const card=el(container,'section',undefined,'human-review-card');card.setAttribute('aria-label','Pending human authorization');
    const head=el(card,'div',undefined,'human-review-header');const ico=el(head,'div',undefined,'human-review-icon');ico.append(humanMark());const wording=el(head,'div');el(wording,'small','HUMAN IN THE LOOP · WORKFLOW PAUSED','eyebrow');el(wording,'h3',legacyPending?'Authorize pending Gmail':n.label||'Human authorization');el(wording,'p','Run #'+r.id.slice(0,8)+' · review required','muted');el(head,'span','● Awaiting you','human-review-status');
    const preview=r.steps[n.id].output?.values||[];if(preview.length)el(card,'pre',JSON.stringify(preview.slice(-3),null,2).slice(0,1600),'human-review-evidence');
    const email=r.humanGmailReview;
    if(email){el(card,'h4','Review exact outgoing email');el(card,'pre','To: '+email.action.target+'\nSubject: '+email.action.subject+'\n\n'+email.action.text,'human-review-evidence');el(card,'p','Your approval authorizes this exact email once. Gmail connection '+email.binding+'.','muted');}
    else el(card,'p','Approve this step to continue. Every other external write still requires its own exact-payload approval.','muted');
    const actions=el(card,'div',undefined,'controls');
    control(actions,email?'Approve & send Gmail':'Approve human step',async()=>{if(!confirm(email?'Authorize one email to '+email.action.target+' with subject '+email.action.subject+'?':'Approve this human workflow step? External writes still require separate approval.'))return;await api('/api/dag/run/'+r.id+'/decide',email?{approve:true,emailProof:email.proof}:{approve:true});await poll();},'primary');
    if(!legacyPending)control(actions,'Decline',async()=>{await api('/api/dag/run/'+r.id+'/decide',{approve:false});await poll();},'outline');
  }
  function paintRuns() {
    if(approvalDock){approvalDock.replaceChildren();const live=matchingRun();approvalDock.hidden=!(live?.status==='waiting_approval'||live?.humanGmailReview?.pendingWrite);if(!approvalDock.hidden)humanReview(approvalDock,live);}
    paintHistory();
    details.replaceChildren();
    paintTrace();
  }

  function paintHistory() {
    const query = search.value.trim().toLowerCase().replace(/^#/, '');
    const matches = model.runs.filter(r => {
      const fields = [r.id, r.source || 'manual', r.version ? 'v' + r.version : 'legacy',
        r.input.priority, r.status, r.status.replaceAll('_', ' '), emailOutcome(r)];
      if (!fields.some(value => value?.toLowerCase().includes(query))) return false;
      switch (filter.value) {
        case 'review': return ['waiting_approval', 'waiting_review'].includes(r.status);
        case 'failed': return r.status === 'failed';
        case 'succeeded': return r.status === 'succeeded';
        case 'failover': return r.events.some(e => e.kind === 'failover');
        case 'bounced': return r.graph.nodes.some(n => n.type === 'gmail' && r.steps[n.id]?.delivery?.status === 'bounced');
        default: return true;
      }
    });
    const hidden = selectedRun && !matches.some(r => r.id === selectedRun);
    count.textContent = matches.length + ' of ' + model.runs.length + ' runs' +
      (hidden ? ' · Selected trace outside results' : '');
    reset.disabled = !search.value && !filter.value;
    list.replaceChildren();
    if (!model.runs.length)
      el(list, 'p', 'Run the saved graph to see branch decisions, retries and approvals.');
    else if (!matches.length) el(list, 'p', 'No matching runs. Try another search or clear filters.');
    for (const r of matches) {
      const b = control(
        list,
        (r.source || 'manual') +
          ' · ' +
          (r.version ? 'v' + r.version : 'legacy') +
          ' · #' +
          r.id.slice(0, 8) +
          ' · ' +
          r.input.priority +
          ' · ' +
          r.status.replaceAll('_', ' ') + emailOutcome(r),
        () => {
          selectedRun = r.id;
          showPreview = false;
          paint();
          paintDependencies();
          paintRuns();
        },
        'run ' + (r.id === selectedRun ? 'sel' : ''),
      );
      if (r.created) el(b, 'small', ' · ' + new Date(r.created).toLocaleString());
      b.setAttribute('aria-pressed', String(r.id === selectedRun));
    }
  }

  function paintTrace() {
    const r = model.runs.find((x) => x.id === selectedRun);
    el(details, 'h2', 'Execution trace');
    if (!r) {
      el(details, 'p', 'Select a run.');
      return;
    }
    el(
      details,
      'p',
      r.status.replaceAll('_', ' ') + ' · ' + r.effects.length + ' simulated effects recorded' + emailOutcome(r),
      emailOutcome(r).includes('bounced')?'danger-text':r.status === 'succeeded' ? 'ok' : 'muted',
    );
    el(details, 'small', 'Run #' + r.id, 'muted');
    const agentNodes=r.graph.nodes.filter(n=>n.type==='agent');
    if(agentNodes.length){
      const proof=el(details,'section',undefined,'panel dag-agent-evidence');
      el(proof,'h3','Agent execution evidence');
      el(proof,'p',agentNodes.some(n=>n.provider==='deterministic-test')?'Synthetic test adapter · recorded attempts, not independent AI models.':'Recorded worker attempts · configured local model.','muted');
      for(const n of agentNodes){
        const step=r.steps[n.id],primary=agentRoute(n),reserve=AGENT_ROUTES[primary];
        const row=el(proof,'div',undefined,'dag-agent-evidence-row');row.dataset.nodeId=n.id;
        for(const [name,role] of [[primary,'Primary'],[reserve,'Reserve']]){
          const cell=el(row,'div',undefined,'dag-agent-evidence-role');
          if(typeof window.relayForgePortrait==='function')cell.append(window.relayForgePortrait(name,36));
          const labels=el(cell,'div');el(labels,'strong',name);
          const completed=step?.agent?.completedBy===name,attempted=r.events.some(e=>e.node===n.id&&e.kind==='claimed'&&e.agent===name);
          el(labels,'small',role+' · '+(completed?'Completed':attempted?'Attempted':role==='Reserve'?'Standby':'Not started'),completed?'ok':'muted');
        }
      }
    }
    for(const n of r.graph.nodes.filter(n=>n.type==='gmail'&&r.steps[n.id]?.status==='succeeded')){
      const step=r.steps[n.id],delivery=step.delivery;
      const card=el(details,'section',undefined,'panel');
      el(card,'h3','Gmail delivery status');
      const state = gmailDeliveryState(step);
      if (state === 'missing') {
        el(card, 'p', 'Gmail receipt missing. Delivery cannot be verified.', 'danger-text');
        continue;
      }
      if (step.receipt) el(card,'p','Provider submission accepted · receipt '+step.receipt,'muted');
      const operatorConfirmed = state === 'operator';
      const inboxConfirmed = state === 'inbox';
      const confirmed = operatorConfirmed || inboxConfirmed;
      const bounced = state === 'bounced';
      const badge=el(card,'strong',bounced?'✕ BOUNCED · '+delivery.code:confirmed?'✓ DELIVERY CONFIRMED':'✕ DELIVERY NOT CONFIRMED','dag-delivery-badge '+(confirmed&&!bounced?'dag-delivery-confirmed':'dag-delivery-negative'));
      badge.setAttribute('role','status');
      el(card,'p',bounced?delivery.reason:inboxConfirmed?delivery.reason:operatorConfirmed?'Recipient receipt confirmed by the local operator. This is a human acknowledgement, not a Gmail provider delivery receipt.':delivery?.reason||'Gmail acceptance alone does not prove receipt.');
      if(operatorConfirmed&&!bounced)el(card,'small','Receipt acknowledged '+new Date(step.recipientConfirmation.confirmedAt).toLocaleString());
      if(model.canConfirmRecipientReceipt&&!confirmed&&!bounced)control(card,'Confirm recipient receipt',async()=>{
        if(!confirm('Confirm that '+n.target+' actually received this exact email (subject: '+n.subject+'). Check the recipient inbox first. This is not a provider delivery receipt.'))return;
        await api('/api/dag/delivery/confirm-receipt',{id:r.id,node:n.id,receipt:step.receipt,confirmed:true});await poll();paintRuns();
      },'outline');
      if(delivery?.checkedAt)el(card,'small','Last checked '+new Date(delivery.checkedAt).toLocaleString());
      if(model.connections.includes('gmail_read')&&delivery?.status!=='bounced'){
        el(card,'p','Verify checks the exact sent receipt and correlated bounce or recipient-inbox evidence; an unconfirmed result is not a failed delivery.','muted');
        control(card,'Verify Gmail delivery',async()=>{
          await api('/api/dag/delivery/reconcile',{id:r.id,node:n.id});
          await poll();paintRuns();
        },'primary');
      }
    }
    if (dirty || r.version !== base)
      el(details, 'p', 'This run uses a different snapshot from the canvas.', 'muted');
    if (r.review) {
      el(
        details,
        'h3',
        r.status === 'uncertain' ? 'Check delivery before resolving' : 'Live write · ' + r.review.action.type,
      );
      el(details, 'pre', JSON.stringify(r.review.action, null, 2), 'node-preview');
      if (['waiting_review', 'uncertain'].includes(r.status)&&!r.humanGmailReview?.pendingWrite) {
        el(details, 'p', 'Review in the VS Code terminal from the RelayForge folder.', 'muted');
        const cmd = 'npm run review -- ' + r.id;
        el(details, 'pre', cmd, 'node-preview');
        control(details, 'Copy review command', async () => {
          await navigator.clipboard.writeText(cmd);
          notice.textContent = 'Review command copied';
        });
      }
    }
    if((r.status==='waiting_approval'||r.humanGmailReview?.pendingWrite)&&matchingRun()?.id!==r.id)humanReview(details,r);
    for (const event of r.events) {
      const row = el(details, 'div', undefined, 'row');
      el(
        row,
        'strong',
        event.node + ' · ' + event.kind + (event.agent ? ' · ' + event.agent : ''),
        event.kind === 'failed' ? 'failed' : event.kind === 'retry' ? 'retry' : 'muted',
      );
      el(row, 'span', event.message + (event.provider ? ' · '+event.provider+' · '+event.worker : ''));
    }
    for (const n of r.graph.nodes.filter((n) => ['github', 'npm', 'agent', 'summary', 'mail_intake'].includes(n.type))) {
      const step = r.steps[n.id];
      if (step.status === 'succeeded') {
        el(details, 'strong', n.label || DAG_TYPES[n.type].title);
        el(details, 'pre', step.output.values.at(-1), 'node-preview');
      }
      if (step.status === 'waiting_worker' && !model.workers.some((w) => w.capabilities.includes(n.type==='agent' && n.provider==='deterministic-test' ? 'agent-test' : n.type)))
        el(
          details,
          'p',
          n.provider==='deterministic-test' ? 'Test worker offline. Use npm run test:centre in a separate terminal.' : 'Waiting for a compatible worker. For Apple Intelligence, run npm run agent and restart the worker.',
          'muted',
        );
    }
    const data = el(details, 'details');
    el(data, 'summary', 'Inspect step output JSON');
    el(data, 'pre', JSON.stringify(r.steps, null, 2));
  }
  async function poll() {
    const next = await api('/api/dag');
    if (!root.isConnected) return;
    const changed = JSON.stringify(next.runs) !== JSON.stringify(model.runs);
    const refresh = next.version !== model.version || next.published !== model.published;
    model = next;
    connectionStatus();
    showRuntime();
    if (refresh) paintVersions();
    if (changed) {
      if (!selectedRun) selectedRun = model.runs[0]?.id;
      if (!dirty && !board.querySelector('.dragging')) { paint(); paintDependencies(); }
      paintRuns();
    }
  }
  const editorHead=el(root,'div',undefined,'dag-editor-head');
  const identity=el(editorHead,'div',undefined,'dag-editor-identity');
  el(identity,'div','WORKSPACE / AUTOMATION','eyebrow');
  el(identity,'h1','Workflow editor','dag-editor-title');
  graphMeta=el(identity,'small',undefined,'dag-editor-meta');
  const actions=el(editorHead,'div',undefined,'dag-editor-actions');
  const top=el(root,'div',undefined,'dag-toolbar dag-edit-controls');
  const nodeLibrary=el(top,'div',undefined,'dag-library-controls');
  el(nodeLibrary,'span','NODE LIBRARY','eyebrow');
  const editorNav=el(top,'div',undefined,'dag-editor-nav');
  approvalDock=el(root,'div',undefined,'human-review-dock');approvalDock.hidden=true;
  const templatePanel=el(root,'section',undefined,'dag-template-panel');
  el(templatePanel,'h2','Workflow templates');
  el(templatePanel,'p','Load a draft to explore the graph. Nothing runs automatically.','muted');
  const templates=el(templatePanel,'div',undefined,'dag-template-buttons');
  templates.addEventListener('click',e=>{
    if(e.target.closest('button'))requestAnimationFrame(()=>root.scrollIntoView({block:'start'}));
  });

  const versions = el(root, 'div', undefined, 'dag-toolbar');
  const runtime = el(root, 'div', undefined, 'dag-toolbar');
  const health = el(runtime, 'strong');
  const when = el(runtime, 'span', undefined, 'muted');
  const minutes = el(runtime, 'input');
  minutes.type = 'number';
  minutes.min = 1;
  minutes.max = 10080;
  minutes.value = model.schedule?.minutes || 60;
  minutes.setAttribute('aria-label', 'Interval in minutes');
  el(runtime, 'span', 'min');
  const lane = dropdown(
    runtime,
    [
      ['standard', 'Standard'],
      ['urgent', 'Urgent'],
    ],
    'Scheduled priority',
  );
  lane.value = model.schedule?.priority || 'standard';
  control(runtime, 'Set schedule', async () => {
    if (dirty) throw Error('Save your changes before scheduling.');
    await api('/api/dag/schedule', {
      base,
      enabled: true,
      minutes: Number(minutes.value),
      priority: lane.value,
    });
    await poll();
  });
  const stop = control(runtime, 'Stop schedule', async () => {
    await api('/api/dag/schedule', { enabled: false });
    await poll();
  });
  function showRuntime() {
    const s = model.schedule;
    health.textContent =
      (model.mode === 'postgres' ? 'Cluster · term ' + model.epoch + ' · ' : 'Local · ') +
      model.workers.length +
      ' workers · ' +
      (model.workers.some((w) => w.capabilities.includes('agent')) ? 'AI worker connected' : 'No AI worker') + (model.workers.some(w=>w.capabilities.includes('agent-test')) ? ' · deterministic test enabled' : '');
    health.title =
      (model.mode === 'postgres'
        ? 'Coordinator ' + model.instance.slice(0, 8) + (model.leader ? ' · leader' : ' · standby') + ' | '
        : '') + model.workers.map((w) => w.worker + ' · ' + w.capabilities.join(', ')).join(' | ');
    const label = s
      ? 'v' +
        s.version +
        ' · ' +
        s.priority +
        ' every ' +
        s.minutes +
        ' min · next ' +
        new Date(s.next).toLocaleString()
      : 'Schedule off';
    if (when.textContent !== label) when.textContent = label;
    stop.disabled = !s;
  }
  showRuntime();
  const integrations = el(root, 'details', undefined, 'hook-example');
  const summary = el(integrations, 'summary');
  function connectionStatus() {
    summary.textContent = 'OAuth connections · ' + (model.connections.join(', ') || 'No accounts linked');
  }
  connectionStatus();
  integrations.addEventListener('toggle',()=>{if(integrations.open) mountConnections(integrations);},{once:true});
  el(
    integrations,
    'p',
    'Connect below or use the VS Code terminal commands. Each service has one connection.',
  );
  for (const type of writes) el(integrations, 'pre', 'npm run connect -- ' + type, 'node-preview');
  el(
    integrations,
    'p',
    'Review all pending deliveries with npm run review. Approval is required even for scheduled or webhook runs.',
  );
  const example = el(root, 'details', undefined, 'hook-example');
  el(example, 'summary', 'Send a local webhook event');
  el(
    example,
    'p',
    'Publish a version first. Use a new event key for each admission. Repeating a key returns the original run.',
  );
  el(
    example,
    'pre',
    `curl ${location.origin}/hooks/admissions ${model.securedHook ? '-H "Authorization: Bearer $RELAY_WEBHOOK_TOKEN" ' : ''}-H 'Content-Type: application/json' -H 'Idempotency-Key: admission-001' -d '{"priority":"urgent"}'`,
  );
  function paintVersions() {
    versions.replaceChildren();
    el(versions, 'strong', 'Draft v' + base);
    const history = dropdown(
      versions,
      model.history.map((x) => [x.id, 'v' + x.id + ' · ' + new Date(x.created).toLocaleString()]),
      'Version history',
    );
    control(versions, 'Load as draft', async () => {
      if (dirty) throw Error('Save or discard edits before loading a version.');
      const snapshot = await api('/api/dag/versions/' + history.value);
      if (dirty) return;
      graph = snapshot.graph;
      base = model.version;
      selected = graph.nodes[0].id;
      dirty = snapshot.id !== base;
      paint();
      paintInspector();
      paintRuns();
      updateToolbar();
      paintVersions();
    });
    control(versions, 'Discard edits', () => {
      graph = structuredClone(model.graph);
      base = model.version;
      dirty = false;
      selected = graph.nodes[0].id;
      paint();
      paintInspector();
      paintRuns();
      updateToolbar();
      paintVersions();
    });
    el(versions, 'span', model.published ? 'Webhook · v' + model.published : 'Webhook off', 'tag');
    const publish = async (enabled) => {
      if (enabled && dirty) throw Error('Save changes before publishing.');
      await api('/api/dag/publish', { base, enabled });
      await poll();
    };
    if (model.published !== base) control(versions, 'Publish v' + base, () => publish(true));
    if (model.published) control(versions, 'Disable webhook', () => publish(false));
    if (base !== model.version)
      el(versions, 'span', 'A newer version exists. Load it to continue.', 'danger-text');
  }
  const nodeType = dropdown(
    nodeLibrary,
    Object.entries(DAG_TYPES)
      .filter(([k]) => k !== 'trigger')
      .map(([k, v]) => [k, v.title]),
    'Node type',
  );
  nodeType.value = 'gmail';
  const pickerMark=el(nodeLibrary,'span',undefined,'dag-picker-mark');
  const updatePickerMark=()=>{
    pickerMark.replaceChildren();
    const mark=connectorMark(nodeType.value);
    if(mark){pickerMark.append(mark);pickerMark.title=connectorMarks[nodeType.value].name;}
    else {pickerMark.textContent=DAG_TYPES[nodeType.value]?.icon||'＋';pickerMark.title=DAG_TYPES[nodeType.value]?.title||'Choose a node';}
  };
  nodeLibrary.insertBefore(pickerMark,nodeType);
  nodeType.addEventListener('change',updatePickerMark);
  updatePickerMark();
  const nodeSearch=el(nodeLibrary,'input',undefined,'dag-node-search');
  nodeSearch.type='search';nodeSearch.placeholder='Find node…';nodeSearch.setAttribute('aria-label','Search node types');
  nodeLibrary.insertBefore(nodeSearch,nodeType);
  const nodeOptions=Array.from(nodeType.options).map(o=>[o.value,o.textContent]);
  nodeSearch.addEventListener('input',()=>{
    const q=nodeSearch.value.trim().toLowerCase(), old=nodeType.value;
    nodeType.replaceChildren();
    for(const [value,name] of nodeOptions.filter(([v,n])=>(v+' '+n).toLowerCase().includes(q))){
      const option=el(nodeType,'option',name);option.value=value;
    }
    if(Array.from(nodeType.options).some(o=>o.value===old))nodeType.value=old;
    addNodeButton.disabled=!nodeType.options.length;
    updatePickerMark();
  });
  function appendNode(connect=false) {
    if (graph.nodes.length >= 32) throw Error('32-node limit');
    const id = crypto.randomUUID();
    const preset = WATCH_DAG.nodes.find((n) => n.type === nodeType.value);
    const anchor=graph.nodes.find(n=>n.id===selected);
    if(connect&&(!anchor||anchor.type==='route'))throw Error('Select a non-condition source node or connect a true/false branch manually.');
    const free=(x,y)=>x>=0&&x<=3000&&y>=0&&y<=1600&&!graph.nodes.some(n=>x<n.x+160&&x+160>n.x&&y<n.y+90&&y+90>n.y);
    const candidates=[];
    if(anchor)candidates.push([anchor.x+184,anchor.y],[anchor.x,anchor.y+110],[anchor.x+184,anchor.y+110]);
    for(let y=26;y<=1600;y+=108)for(let x=28;x<=3000;x+=184)candidates.push([x,y]);
    const position=candidates.find(([x,y])=>free(x,y));
    if(!position)throw Error('No free node placement. Move an existing node first.');
    graph.nodes.push({
      ...preset,
      id,
      type: nodeType.value,
      x: position[0],
      y: position[1],
    });
    if(connect)graph.edges.push({id:crypto.randomUUID(),from:anchor.id,to:id,when:'always'});
    selected = id;
    markDirty();
    paint();
    paintInspector();
  }
  const addNodeButton=control(nodeLibrary,'＋ Add node',()=>appendNode());
  control(nodeLibrary,'Add & connect',()=>appendNode(true),'outline');
  function newBlank(){
    if(dirty)throw Error('Save or discard edits first.');
    graph={nodes:[{id:'start',type:'trigger',x:28,y:160}],edges:[]};selected='start';markDirty();paint();paintInspector();paintRuns();updateToolbar();
    notice.textContent='Draft · add reusable nodes, then connect each node before saving.';
  }
  control(templates, 'New blank workflow',newBlank);
  control(editorNav,'New workflow',newBlank);
  control(templates, 'New write workflow', () => {
    if (dirty) throw Error('Save or discard edits first.');
    if (!writes.includes(nodeType.value))
      throw Error('Select Send Gmail, Post to Slack or Append Sheets row first.');
    graph = {
      nodes: [
        { id: 'start', type: 'trigger', x: 125, y: 160 },
        { id: 'delivery', type: nodeType.value, x: 430, y: 160 },
      ],
      edges: [{ id: 'send', from: 'start', to: 'delivery', when: 'always' }],
    };
    selected = 'delivery';
    markDirty();
    paint();
    paintInspector();
    paintRuns();
  });
  control(templates,'Review prepared email',async()=>{
    if(dirty)throw Error('Save or discard edits before opening the private draft.');
    const {draft}=await api('/api/local-mail-draft');
    if(!draft)throw Error('No prepared local draft.');
    graph=structuredClone(draft);
    selected=graph.nodes.find(n=>n.type==='gmail')?.id;
    markDirty();paint();paintInspector();paintRuns();updateToolbar();
    notice.textContent='Review-only email draft · required photo must be selected before saving';
    root.scrollIntoView({block:'start'});
  });
  control(templates,'Gmail automation',()=>{
    if(dirty)throw Error('Save or discard edits before loading a template.');
    graph={nodes:[
      {id:'start',type:'trigger',label:'New request',x:28,y:160},
      {id:'prepare',type:'transform',label:'Prepare request',x:210,y:160},
      {id:'draft',type:'agent',label:'Wanda · Draft email',agentRole:'Wanda',provider:'apple',tool:'upstream',memory:0,task:'Write a concise email summary using only the supplied request evidence. Clearly say if evidence is missing. Do not send, invent details, or change recipients.',x:392,y:160},
      {id:'human',type:'approval',label:'Human authorization',x:574,y:160},
      {id:'delivery',type:'gmail',label:'Review and send',target:'',subject:'RelayForge workflow update',text:'Here is the reviewed workflow summary.',includeResult:true,x:770,y:160}
    ],edges:[
      {id:'e1',from:'start',to:'prepare',when:'always'},
      {id:'e2',from:'prepare',to:'draft',when:'always'},
      {id:'e3',from:'draft',to:'human',when:'always'},
      {id:'e4',from:'human',to:'delivery',when:'always'}
    ]};
    selected='delivery';markDirty();paint();paintInspector();paintRuns();updateToolbar();
    notice.textContent='Unsaved Gmail automation · choose a recipient; every live email requires review';
  });
  control(templates,'Support routing',()=>{
    if(dirty)throw Error('Save or discard edits before loading a template.');
    graph={nodes:[
      {id:'start',type:'trigger',label:'New support request',x:28,y:180},
      {id:'prepare',type:'transform',label:'Prepare request',x:210,y:180},
      {id:'triage',type:'agent',label:'Wanda · Triage',agentRole:'Wanda',provider:'apple',tool:'upstream',memory:0,task:'Classify the support request. Return URGENT or STANDARD and a factual summary. Abstain if evidence is missing.',x:392,y:180},
      {id:'condition',type:'route',label:'Urgent?',contains:'URGENT',x:574,y:180},
      {id:'alert',type:'slack',label:'Alert team',target:'',text:'Review the support request',includeResult:true,x:770,y:75},
      {id:'reply',type:'gmail',label:'Prepare reply',target:'',subject:'Support request',text:'Thank you for contacting support.',includeResult:true,x:770,y:283}
    ],edges:[
      {id:'e1',from:'start',to:'prepare',when:'always'},
      {id:'e2',from:'prepare',to:'triage',when:'always'},
      {id:'e3',from:'triage',to:'condition',when:'always'},
      {id:'e4',from:'condition',to:'alert',when:'true'},
      {id:'e5',from:'condition',to:'reply',when:'false'}
    ]};
    selected='triage';markDirty();paint();paintInspector();paintRuns();
    notice.textContent='Unsaved support draft · configure test destinations before saving; every write needs approval';
  });
  control(templates, 'Agent team', () => {
    if (dirty) throw Error('Save or discard edits before loading a template.');
    const testing = model.workers.some(w => w.capabilities.includes('agent-test'));
    graph = teamWorkflow(testing ? 'deterministic-test' : 'apple');
    selected='agent0';
    markDirty(); paint(); paintInspector(); paintRuns();
    notice.textContent = testing ? 'Unsaved · deterministic test team, no AI' : 'Unsaved · Apple Intelligence team';
  });
  control(templates,'Advanced agent review',()=>{
    if(dirty)throw Error('Save or discard edits before loading a template.');
    const testing=model.workers.some(w=>w.capabilities.includes('agent-test'));
    graph=advancedTeamWorkflow(testing?'deterministic-test':'apple');selected='triage';
    markDirty();paint();paintInspector();paintRuns();updateToolbar();
    notice.textContent=testing?'Unsaved advanced synthetic team · test adapter, no AI or external writes':'Unsaved advanced incident review · local AI and human approval';
  });
  control(templates, 'Repository monitor', () => {
    if (dirty) throw Error('Save or discard edits before loading the template.');
    graph = structuredClone(WATCH_DAG);
    selected = 'repo';
    markDirty();
    paint();
    paintInspector();
    paintRuns();
  });
  control(templates, 'Reset demo', () => {
    graph = structuredClone(DEFAULT_DAG);
    selected = graph.nodes[0].id;
    markDirty();
    paint();
    paintInspector();
  });
  saveButton = control(
    actions,
    'Save workflow',
    async () => {
      validateDag(graph);
      if(graph.nodes.some(n=>n.requireAttachment&&!n.attachment))throw Error('Choose the required photo attachment before saving.');
      const saved = await api('/api/dag/graph', { graph, base });
      base = saved.id;
      dirty = JSON.stringify(saved.graph) !== JSON.stringify(graph);
      await poll();
      paintVersions();
      paint();
      paintRuns();
      updateToolbar();
    },
    'primary',
  );
  notice = el(identity,'span',undefined,'dag-editor-notice muted');
  const copilot=el(root,'details',undefined,'panel rf-copilot');
  el(copilot,'summary','Workflow draft assistant · local rules');
  el(copilot,'p','Describe a supported task. Preview a proposed graph; nothing is saved, published or run automatically. Do not enter secrets or private customer data.','muted');
  const draftControls=el(copilot,'div',undefined,'controls');
  const prompt=el(draftControls,'input');
  prompt.placeholder='e.g. summarize support tickets for review';
  prompt.maxLength=400;prompt.setAttribute('aria-label','Describe a workflow');
  const preview=el(copilot,'div',undefined,'muted');
  let planned;
  const apply=control(draftControls,'Apply draft',()=>{
    if(dirty)throw Error('Save or discard current edits first.');
    if(!planned?.supported)throw Error('Generate a supported draft first.');
    graph=structuredClone(planned.graph);selected=graph.nodes[0].id;
    markDirty();paint();paintInspector();paintRuns();updateToolbar();
    notice.textContent='Unsaved assistant draft · '+(planned.missing.length?'configure missing fields before saving':'review before saving and running');
    planned=undefined;apply.disabled=true;prompt.value='';preview.textContent='Review the graph in Mission Control.';
    root.scrollIntoView({block:'start'});
  },'primary');
  apply.disabled=true;
  prompt.addEventListener('input',()=>{planned=undefined;apply.disabled=true;preview.textContent=''});
  control(draftControls,'Preview workflow',()=>{
    planned=undefined;apply.disabled=true;preview.replaceChildren();
    const hasTest=model.workers.some(w=>w.capabilities.includes('agent-test'));
    planned=planWorkflow(prompt.value,hasTest?'deterministic-test':'apple');
    if(!planned.supported){preview.textContent=planned.reason;return;}
    el(preview,'strong',planned.title);
    el(preview,'p',planned.graph.nodes.map(n=>n.label||DAG_TYPES[n.type].title).join(' → '));
    el(preview,'p',planned.missing.length?'Required before saving: '+planned.missing.join('; '):'Draft graph validated against supported nodes.');
    el(preview,'p',planned.method+' · '+planned.safe);
    apply.disabled=false;
  });

  const layout = el(root, 'div', undefined, 'dag-layout'),
    canvas = el(layout, 'section', undefined, 'dag-canvas');
  const strip = el(canvas, 'div', undefined, 'dag-strip');
  canvasTitle=el(strip, 'strong', 'Workflow canvas');
  const modes=el(strip,'div',undefined,'dag-view-modes');
  previewModeButton=control(modes,'Preview flow',()=>{showPreview=true;paint();paintDependencies();});
  executionModeButton=control(modes,'Execution status',()=>{if(!matchingRun())return;showPreview=false;paint();paintDependencies();});
  flowLabel=el(strip,'span','Preview flow · not execution','tag dag-motion-label');
  control(strip, '−', () => {
    zoom = Math.max(0.4, zoom - 0.1);
    boardSize();
    edges();
  });
  scaleLabel = el(strip, 'span', '72%', 'tag');
  control(strip, '+', () => {
    zoom = Math.min(1.25, zoom + 0.1);
    boardSize();
    edges();
  });
  motionToggle=control(strip,'Pause motion',()=>{
    previewMotion=!previewMotion;
    motionToggle.textContent=previewMotion?'Pause motion':'Play motion';
    edges();
  });
  const focusButton=control(strip,'Focus canvas',()=>{
    const focused=root.classList.toggle('dag-focus-canvas');
    focusButton.textContent=focused?'Exit focus':'Focus canvas';
    focusButton.setAttribute('aria-pressed',String(focused));
  });
  focusButton.setAttribute('aria-pressed','false');
  control(strip,'Fit view',()=>{
    const w=Math.max(960,...graph.nodes.map(n=>n.x+166));
    zoom=Math.max(.25,Math.min(1.25,(viewport.clientWidth-16)/w));boardSize();edges();
    viewport.scrollLeft=0;viewport.scrollTop=0;paintDependencies();
  });
  const viewport = el(canvas, 'div', undefined, 'dag-viewport');
  board = el(viewport, 'div', undefined, 'dag-board');
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('dag-wires');
  svg.setAttribute('aria-hidden', 'true');
  board.append(svg);
  const legend=el(canvas,'div',undefined,'dag-canvas-legend');
  el(legend,'span','● Completed');el(legend,'span','◉ Executing');el(legend,'span','○ Inactive');
  el(legend,'span','◈ Waiting / review','dag-legend-waiting');
  el(legend,'span','⇄ Standby capability','dag-legend-standby');
  el(legend,'span','Preview signals are illustrative.','dag-legend-caption');
  dependencyDock=el(canvas,'section',undefined,'dag-dependency-dock');
  inspector = el(layout, 'section', undefined, 'inspector');
  const runbar = el(actions, 'section', undefined, 'dag-toolbar dag-run-controls');
  el(runbar, 'strong', 'Synthetic event');
  const p = dropdown(
    runbar,
    [
      ['urgent', 'Urgent admission'],
      ['standard', 'Standard admission'],
    ],
    'Event priority',
  );
  p.value = priority;
  p.onchange = () => (priority = p.value);
  const label = el(runbar, 'label', ' Simulate timeout', 'dag-checkbox');
  const check = el(label, 'input');
  check.type = 'checkbox';
  check.checked = timeout;
  check.onchange = () => (timeout = check.checked);
  let pendingAdmission, lastAdmission;
  runButton = control(
    runbar,
    '▶ Run saved graph',
    async () => {
      const input={priority,timeout,base};
      const signature=JSON.stringify(input);
      if (pendingAdmission?.signature!==signature) pendingAdmission={signature,key:crypto.randomUUID()};
      runButton.disabled=true;
      let r;
      try {
        r=await api('/api/dag/run',input,pendingAdmission.key);
        lastAdmission={input:structuredClone(input),key:pendingAdmission.key,id:r.id};
        pendingAdmission=null; replayButton.disabled=false;
        replayStatus.textContent='Original run '+r.id.slice(0,8)+' · 1 admitted';
      }
      finally { updateToolbar(); }
      selectedRun = r.id;
      showPreview = false;
      await poll();
      paint();
      paintDependencies();
    },
    'primary',
  );
  const replayStatus=el(runbar,'span','Replay reuses an identical event ID.', 'muted');
  const replayButton=control(runbar,'Replay last event ×4',async()=>{
    if(!lastAdmission)throw Error('Run a saved graph first.');
    const event=lastAdmission;
    replayButton.disabled=true;
    let matched=0;
    try{
      for(let i=0;i<4;i++){
        const result=await api('/api/dag/run',event.input,event.key);
        if(result.id!==event.id)throw Error('Idempotency mismatch: stop replaying; inspect runs.');
        replayStatus.textContent='Original run '+event.id.slice(0,8)+' · '+(++matched)+'/4 duplicates matched';
      }
      selectedRun=event.id;showPreview=false;await poll();paint();paintDependencies();
      replayStatus.textContent='1 admitted · 4 duplicate events blocked · same run '+event.id.slice(0,8);
    }finally{replayButton.disabled=false;}
  });
  replayButton.disabled=true;
  // Keep frequently used node and run controls above the canvas; secondary
  // tools sit after the working graph and remain reachable by named controls.
  root.append(templatePanel,copilot);
  control(editorNav,'Templates',()=>templatePanel.scrollIntoView({block:'start'}));
  control(editorNav,'Draft assistant',()=>{copilot.open=true;copilot.scrollIntoView({block:'start'});});

  const management=el(root,'details',undefined,'command-management');
  el(management,'summary','Workflow configuration · versions, scheduling and connectors');
  management.append(versions,runtime,integrations,example);
  runpanel = el(root, 'div', undefined, 'grid');
  const historyPanel = el(runpanel, 'div', undefined, 'panel');
  el(historyPanel, 'h2', 'DAG execution history');
  const filters = el(historyPanel, 'div', undefined, 'controls dag-history-filters');
  const search = el(filters, 'input');
  search.type = 'search';
  search.placeholder = 'Run ID, source, version, priority or status';
  search.setAttribute('aria-label', 'Search executions');
  const filter = dropdown(filters, [
    ['', 'All runs'], ['review', 'Needs review'], ['failed', 'Failed'],
    ['succeeded', 'Succeeded'], ['failover', 'Used failover'], ['bounced', 'Gmail bounced'],
  ], 'Filter executions');
  const reset = control(filters, 'Clear filters', () => {
    search.value = filter.value = '';
    paintHistory();
    search.focus();
  }, 'outline');
  const count = el(historyPanel, 'p', undefined, 'muted');
  count.setAttribute('role', 'status');
  const list = el(historyPanel, 'div');
  const details = el(runpanel, 'div', undefined, 'panel');
  search.oninput = filter.onchange = paintHistory;
  control(editorNav,'Executions',()=>runpanel.scrollIntoView({block:'start'}));
  control(editorNav,'Configuration',()=>{management.open=true;management.scrollIntoView({block:'start'});});
  paintVersions();
  const initialWidth=Math.max(960,...graph.nodes.map(n=>n.x+166));
  zoom=Math.max(.35,Math.min(1,(viewport.clientWidth-20)/initialWidth));
  paint();
  paintInspector();
  paintRuns();
  updateToolbar();
  let polling = false;
  const timer = setInterval(async () => {
    if (!root.isConnected) {
      clearInterval(timer);
      return;
    }
    if (polling) return;
    polling = true;
    try {
      await poll();
    } catch (e) {
      error(e);
    } finally {
      polling = false;
    }
  }, 700);
}
