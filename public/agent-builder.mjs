// Standalone draft editor. Text is rendered with textContent, never as HTML.
export async function mountAgentBuilder(root,api,principal){
 const el=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n;};
 const box=el('section');box.className='panel agent-builder';root.append(box);
 box.append(el('h2','Agent Builder'),el('p','Create reusable read-only agents. Test local inference against supplied evidence before publishing a version. No connector writes, schedules or workflow execution.'));
 if(principal.role!=='owner'){box.append(el('p','Owner access required.'));return;}
 // Cinematic presentation is a non-executing design preview. Form controls stay separate.
 const showcase=el('section');showcase.className='agent-showcase';box.append(showcase);
 const intro=el('div');intro.className='agent-showcase-copy';showcase.append(intro);
 intro.append(el('small','RELAYFORGE / AGENT STUDIO'),el('h2','Build intelligence.\nKeep control.'),el('p','Design a reusable agent, validate its evidence and retain the exact revision your workflow executes.'));
 const jump=el('button','Configure agent ↓');jump.type='button';jump.className='primary';intro.append(jump);
 const deck=el('button');deck.type='button';deck.className='agent-showcase-deck';deck.setAttribute('aria-expanded','false');deck.setAttribute('aria-label','Expand visual preview of the four agent lifecycle cards');showcase.append(deck);
 for(const [i,[title,sub]] of [['VERSION','A durable draft'],['EVIDENCE','Read-only context'],['EVALUATION','Compare against baseline'],['REVIEW','Human approval']].entries()){
  const card=el('span');card.className='agent-deck-card';card.style.setProperty('--card-index',String(i));
  card.append(el('small','RELAYFORGE / '+(i+1)+' OF 4'),el('strong',title),el('span',sub));const motif=el('span');motif.className='agent-deck-motif';motif.setAttribute('aria-hidden','true');for(let j=0;j<25;j++)motif.append(el('i'));card.append(motif);deck.append(card);
 }
 const deckLabel=el('span','Interactive design preview · click to fan out');deckLabel.className='agent-deck-label';deck.append(deckLabel);
 deck.onclick=()=>{const open=deck.getAttribute('aria-expanded')!=='true';deck.setAttribute('aria-expanded',String(open));deck.setAttribute('aria-label',(open?'Collapse':'Expand')+' visual preview of the four agent lifecycle cards');deckLabel.textContent=open?'Design preview · click to collapse':'Interactive design preview · click to fan out';};

 const list=el('select');list.setAttribute('aria-label','Agent profile');
 const name=el('input');name.maxLength=70;name.placeholder='Agent name';
 const instructions=el('textarea');instructions.maxLength=320;instructions.rows=4;instructions.placeholder='Instructions, role and limits';
 const provider=el('select');for(const [v,l] of [['apple','Apple Intelligence (local)'],['deterministic-test','Deterministic test fixture (not AI)']]){const o=el('option',l);o.value=v;provider.append(o);}
 const tool=el('select');for(const [v,l] of [['provided-evidence','Read supplied evidence'],['none','No evidence tool']]){const o=el('option',l);o.value=v;tool.append(o);}
 const question=el('input');question.maxLength=200;question.placeholder='Ask a test question';
 const evidence=el('textarea');evidence.maxLength=1800;evidence.rows=3;evidence.placeholder='Synthetic evidence only, no private records or secrets';
 const columns=el('div');columns.className='agent-builder-columns';box.append(columns);const config=el('section'),chat=el('section');config.className='agent-builder-card';chat.className='agent-builder-card';columns.append(config,chat);jump.onclick=()=>{config.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});};config.append(el('h3','01 / Configuration'));chat.append(el('h3','02 / Test conversation'));
 const field=(label,n,parent=config)=>{const l=el('label',label);l.append(n);parent.append(l);};
 field('Agent profile',list);field('Name',name);field('Model',provider);field('Instructions',instructions);field('Capability',tool);
 const evaluation=el('pre');evaluation.className='agent-evaluation';
 const flow=el('div');flow.className='agent-rsi-flow';flow.setAttribute('aria-label','RSI evaluation lifecycle');
 for(const [i,[label,desc]] of [['Baseline','Published revision'],['Candidate','Saved draft'],['Compare','Synthetic evidence'],['Review','Human decision']].entries()){const node=el('div');node.className='agent-rsi-step';node.append(el('small','0'+(i+1)),el('strong',label),el('span',desc));flow.append(node);}
 const flowStatus=el('p','Preview · no evaluation running');flowStatus.className='agent-rsi-status';flowStatus.setAttribute('role','status');
 const info=el('p');info.setAttribute('role','status');config.append(info);
 const actions=el('div');actions.className='controls';config.append(actions);
 const btn=(p,label)=>{const b=el('button',label);b.type='button';p.append(b);return b;};
 const save=btn(actions,'Save agent draft'),publish=btn(actions,'Publish saved revision');save.className='primary';publish.className='outline';
 const lab=el('section');lab.className='agent-rsi-lab';box.append(lab);
 lab.append(el('h3','03 / Controlled RSI evaluation'),el('p','Versioned improvement · evidence first · human promotion'),flow,flowStatus);
 const resultGrid=el('div');resultGrid.className='agent-rsi-results';lab.append(resultGrid);
 const rubric=el('section');rubric.className='agent-builder-card';rubric.append(el('h3','Benchmark / synthetic evidence'),el('strong','Timeout evidence'),el('p','Check request ID, timeout and receipt uncertainty.'),el('strong','Missing evidence'),el('p','Check whether the agent acknowledges uncertainty.'));resultGrid.append(rubric);
 const scores=el('section');scores.className='agent-builder-card';scores.append(el('h3','Promotion / version safety'),evaluation,el('p','Measured improvement with no regression. Existing workflow pins retain their revision.'));resultGrid.append(scores);
 const rsiActions=el('div');rsiActions.className='controls';scores.append(rsiActions);
 const evalButton=btn(rsiActions,'Evaluate RSI candidate'),promote=btn(rsiActions,'Promote evaluated candidate');evalButton.className='primary';promote.className='outline';
 field('Test message',question,chat);field('Test evidence',evidence,chat);
 const test=btn(chat,'Test agent');test.className='primary';const answer=el('pre');answer.setAttribute('aria-live','polite');chat.append(answer);
 let agents=await api('/api/agent-library'),selected=null,busy=false,evaluating=false;
 const spec=()=>({name:name.value,instructions:instructions.value,provider:provider.value,tool:tool.value});
 const current=()=>agents.find(a=>a.id===selected);
 const clean=()=>{const a=current();return !!a&&JSON.stringify(a.draft)===JSON.stringify({name:name.value.trim(),instructions:instructions.value.trim(),provider:provider.value,tool:tool.value});};
 const status=()=>{const a=current();info.textContent=a?'Draft r'+a.revision+' · '+(a.published?'Published r'+a.published.revision:'Not published'):'New draft · not saved';list.disabled=busy;name.disabled=busy;instructions.disabled=busy;provider.disabled=busy;tool.disabled=busy;publish.disabled=busy||!clean()||a?.published?.revision===a?.revision;save.disabled=busy;test.disabled=busy;evalButton.disabled=busy||!clean()||!a?.published||a.revision===a.published.revision;promote.disabled=busy||!clean()||!a?.evaluation?.eligible;const v=a?.evaluation;flow.classList.toggle('evaluating',evaluating);flow.classList.toggle('evaluated',!!v&&!evaluating);flowStatus.textContent=evaluating?'Actual local evaluation in progress…':v?(v.eligible?'Evaluation complete · human approval required':'Evaluation complete · promotion blocked'):'Preview · no evaluation running';evaluation.textContent=v?'RSI synthetic checks: baseline '+v.baseline+'/'+v.total+' → candidate '+v.candidate+'/'+v.total+' · '+(v.eligible?'Eligible for human promotion':'Not eligible'):'RSI: publish a baseline, edit and save a candidate, then evaluate. No automatic promotion.';};
 function renderList(){list.replaceChildren();const opt=el('option','New agent');opt.value='';list.append(opt);for(const a of agents){const o=el('option',a.draft.name);o.value=a.id;list.append(o);}list.value=selected||'';status();}
 function load(){const a=current(),s=a?.draft||{name:'Support analyst',instructions:'Summarize the evidence in two sentences. If it does not support an answer, say what is missing. Never perform an action.',provider:'apple',tool:'provided-evidence'};name.value=s.name;instructions.value=s.instructions;provider.value=s.provider;tool.value=s.tool;answer.textContent='';status();}
 async function run(fn){if(busy)return;busy=true;status();try{await fn();}catch(e){answer.textContent=e.message;}finally{busy=false;status();}}
 list.onchange=()=>{selected=list.value||null;load();};for(const n of [name,instructions,provider,tool])n.oninput=status;
 save.onclick=()=>run(async()=>{const a=current();agents=await api('/api/agent-library/save','POST',{...spec(),id:a?.id,base:a?.revision});selected=a?.id||agents.at(-1).id;renderList();load();answer.textContent='Draft saved. No execution occurred.';});
 publish.onclick=()=>run(async()=>{const a=current();if(!clean())throw Error('Save the draft first');agents=await api('/api/agent-library/publish','POST',{id:a.id,base:a.revision,confirm:true});renderList();answer.textContent='Published immutable revision. Nothing executed.';});
 evalButton.onclick=()=>run(async()=>{const a=current();if(!clean())throw Error('Save candidate first');answer.textContent='Evaluating baseline and candidate locally. This may take several minutes.';evaluating=true;status();try{agents=await api('/api/agent-library/evaluate','POST',{id:a.id,base:a.revision});renderList();answer.textContent='Synthetic evaluation complete; review results before promotion.';}finally{evaluating=false;status();}});
 promote.onclick=()=>run(async()=>{const a=current();if(!clean()||!a.evaluation?.eligible)throw Error('Evaluate current candidate first');agents=await api('/api/agent-library/promote','POST',{id:a.id,base:a.revision,confirm:true});renderList();answer.textContent='Evaluated candidate promoted by explicit approval. Existing workflow pins remain unchanged.';});
 test.onclick=()=>run(async()=>{answer.textContent='Testing local adapter…';const r=await api('/api/agent-library/test','POST',{spec:spec(),question:question.value,evidence:evidence.value});answer.textContent=r.model+(r.synthetic?' · SYNTHETIC':' · MODEL OUTPUT, NOT INDEPENDENTLY VERIFIED')+'\n'+r.text;});
 renderList();load();
}
