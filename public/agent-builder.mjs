// Standalone draft editor. Text is rendered with textContent, never as HTML.
export async function mountAgentBuilder(root,api,principal){
 const el=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n;};
 const box=el('section');box.className='panel agent-builder';root.append(box);
 box.append(el('h2','Agent Builder'),el('p','Create reusable read-only agents. Test local inference against supplied evidence before publishing a version. No connector writes, schedules or workflow execution.'));
 if(principal.role!=='owner'){box.append(el('p','Owner access required.'));return;}
 const list=el('select');list.setAttribute('aria-label','Agent profile');
 const name=el('input');name.maxLength=70;name.placeholder='Agent name';
 const instructions=el('textarea');instructions.maxLength=320;instructions.rows=4;instructions.placeholder='Instructions, role and limits';
 const provider=el('select');for(const [v,l] of [['apple','Apple Intelligence (local)'],['deterministic-test','Deterministic test fixture (not AI)']]){const o=el('option',l);o.value=v;provider.append(o);}
 const tool=el('select');for(const [v,l] of [['provided-evidence','Read supplied evidence'],['none','No evidence tool']]){const o=el('option',l);o.value=v;tool.append(o);}
 const question=el('input');question.maxLength=200;question.placeholder='Ask a test question';
 const evidence=el('textarea');evidence.maxLength=1800;evidence.rows=3;evidence.placeholder='Synthetic evidence only, no private records or secrets';
 const columns=el('div');columns.className='agent-builder-columns';box.append(columns);const config=el('section'),chat=el('section');config.className='agent-builder-card';chat.className='agent-builder-card';columns.append(config,chat);config.append(el('h3','01 / Configuration'));chat.append(el('h3','02 / Test conversation'));
 const field=(label,n,parent=config)=>{const l=el('label',label);l.append(n);parent.append(l);};
 field('Agent profile',list);field('Name',name);field('Model',provider);field('Instructions',instructions);field('Capability',tool);
 const info=el('p');info.setAttribute('role','status');config.append(info);
 const actions=el('div');actions.className='controls';config.append(actions);
 const btn=(p,label)=>{const b=el('button',label);b.type='button';p.append(b);return b;};
 const save=btn(actions,'Save agent draft'),publish=btn(actions,'Publish saved revision');save.className='primary';publish.className='outline';
 field('Test message',question,chat);field('Test evidence',evidence,chat);
 const test=btn(chat,'Test agent');test.className='primary';const answer=el('pre');answer.setAttribute('aria-live','polite');chat.append(answer);
 let agents=await api('/api/agent-library'),selected=null,busy=false;
 const spec=()=>({name:name.value,instructions:instructions.value,provider:provider.value,tool:tool.value});
 const current=()=>agents.find(a=>a.id===selected);
 const clean=()=>{const a=current();return !!a&&JSON.stringify(a.draft)===JSON.stringify({name:name.value.trim(),instructions:instructions.value.trim(),provider:provider.value,tool:tool.value});};
 const status=()=>{const a=current();info.textContent=a?'Draft r'+a.revision+' · '+(a.published?'Published r'+a.published.revision:'Not published'):'New draft · not saved';publish.disabled=busy||!clean()||a?.published?.revision===a?.revision;save.disabled=busy;test.disabled=busy;};
 function renderList(){list.replaceChildren();const opt=el('option','New agent');opt.value='';list.append(opt);for(const a of agents){const o=el('option',a.draft.name);o.value=a.id;list.append(o);}list.value=selected||'';status();}
 function load(){const a=current(),s=a?.draft||{name:'Support analyst',instructions:'Summarize the evidence in two sentences. If it does not support an answer, say what is missing. Never perform an action.',provider:'apple',tool:'provided-evidence'};name.value=s.name;instructions.value=s.instructions;provider.value=s.provider;tool.value=s.tool;answer.textContent='';status();}
 async function run(fn){if(busy)return;busy=true;status();try{await fn();}catch(e){answer.textContent=e.message;}finally{busy=false;status();}}
 list.onchange=()=>{selected=list.value||null;load();};for(const n of [name,instructions,provider,tool])n.oninput=status;
 save.onclick=()=>run(async()=>{const a=current();agents=await api('/api/agent-library/save','POST',{...spec(),id:a?.id,base:a?.revision});selected=a?.id||agents.at(-1).id;renderList();load();answer.textContent='Draft saved. No execution occurred.';});
 publish.onclick=()=>run(async()=>{const a=current();if(!clean())throw Error('Save the draft first');agents=await api('/api/agent-library/publish','POST',{id:a.id,base:a.revision,confirm:true});renderList();answer.textContent='Published immutable revision. Nothing executed.';});
 test.onclick=()=>run(async()=>{answer.textContent='Testing local adapter…';const r=await api('/api/agent-library/test','POST',{spec:spec(),question:question.value,evidence:evidence.value});answer.textContent=r.model+(r.synthetic?' · SYNTHETIC':' · MODEL OUTPUT, NOT INDEPENDENTLY VERIFIED')+'\n'+r.text;});
 renderList();load();
}
