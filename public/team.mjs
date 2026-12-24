import { AGENT_ROUTES, DEFAULT_DAG, WATCH_DAG, validateDag } from './dag.mjs';

// An unsaved template. No provider writes, credentials, schedules or webhook publication.
export function teamWorkflow(provider = 'apple') {
  const instructions = [
    'Summarize the ticket priority and available evidence.',
    'Check the evidence and identify missing information.',
    'Verify the preceding claims against the ticket.',
    'Recommend a bounded recovery action. Do not execute it.',
    'Summarize the findings for human review.'
  ];
  const nodes = [
    { id:'start', type:'trigger' },
    { id:'ticket', type:'transform', label:'Ticket received' },
    ...Object.keys(AGENT_ROUTES).map((agentRole,i)=>({
      id:'agent'+i, type:'agent', label:agentRole, agentRole,
      task:instructions[i], provider, tool:'latest', memory:Math.min(i,2)
    })),
    { id:'approve', type:'approval' },
    { id:'result', type:'effect' }
  ].map((node,i)=>({...node, x:30+180*(Math.floor(i/3)%2 ? 2-i%3 : i%3), y:40+138*Math.floor(i/3)}));
  return { nodes, edges:nodes.slice(1).map((n,i)=>({id:'e'+i,from:nodes[i].id,to:n.id,when:'always'})) };
}


// A local, rule-based intent planner. Text never leaves the browser, and is
// not copied into graph parameters or instructions. Unsupported intents abstain.
export function planWorkflow(prompt,provider='apple'){
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>400)
    throw Error('Describe a workflow in 1–400 characters.');
  if(!['apple','deterministic-test'].includes(provider))throw Error('Unknown model adapter');
  const q=prompt.toLowerCase();
  if(/\b(?:delete|purge|payment|purchase|password|secret|credential|shell|execute code|bypass|disable approval)\b/.test(q))
    return {supported:false,reason:'This request needs a separate review. No draft was created.'};
  let title,graph,missing=[];
  const sendTypes=[['gmail',/\b(?:gmail|email|e-mail)\b/],['slack',/\bslack\b/],['sheets',/\b(?:sheets|spreadsheet)\b/]].filter(([,r])=>r.test(q)).map(([type])=>type);
  if(/\b(?:send|post|append|notify|reply)\b/.test(q)&&sendTypes.length){
    title='Approval-gated connector draft';
    const nodes=[{id:'start',type:'trigger',x:30,y:180},{id:'prepare',type:'transform',label:'Prepare request',x:212,y:180}];
    for(const [i,type] of sendTypes.entries()){
      const n={id:'delivery'+i,type,x:394+180*i,y:180,target:'',text:'',includeResult:false};
      if(type==='gmail')n.subject='';
      if(type==='sheets')Object.assign(n,{range:'',text:'[]'});
      nodes.push(n);missing.push(type+' destination and content');
    }
    graph={nodes,edges:nodes.slice(1).map((n,i)=>({id:'plan'+i,from:nodes[i].id,to:n.id,when:'always'}))};
  }else if(/\b(?:repository|repo|github|npm|package)\b/.test(q)){
    title='Repository monitoring draft';
    graph=structuredClone(WATCH_DAG);graph.nodes.find(n=>n.type==='github').target='';
    graph.nodes.find(n=>n.type==='npm').target='';
    const agent=graph.nodes.find(n=>n.type==='agent');agent.provider=provider;agent.tool='upstream';agent.memory=0;
    missing=['GitHub owner/repository','npm package name'];
  }else if(/\b(?:support|ticket|triage|agent|team|analyze|summarize)\b/.test(q)){
    title='Evidence-backed agent review';graph=teamWorkflow(provider);
  }else if(/\b(?:retry|recover|timeout|approval|workflow)\b/.test(q)){
    title='Synthetic recovery rehearsal';graph=structuredClone(DEFAULT_DAG);
  }else return {supported:false,reason:'No supported intent matched. Try support triage, repository monitoring, recovery, or an approval-gated connector draft.'};
  if(!missing.length)validateDag(graph);
  return {supported:true,title,graph,missing,method:'Local rules (not model-generated)',safe:'Review before saving. No automatic publishing, execution or external write.'};
}

// Branching incident-review template: every primary contributes, the engine merges the
// two independent analysis lanes, and only a human can authorize the simulated effect.
export function advancedTeamWorkflow(provider='apple'){
 const agent=(id,agentRole,task,x,y)=>({id,type:'agent',agentRole,label:agentRole,task,provider,tool:'upstream',memory:0,x,y});
 const nodes=[
  {id:'start',type:'trigger',label:'Incident received',x:36,y:190},
  {id:'prepare',type:'transform',label:'Normalize ticket',x:216,y:190},
  agent('triage','Wanda','Classify the supplied incident priority and identify missing evidence.',396,190),
  agent('diagnose','Stark','Analyze only the supplied incident evidence and identify a bounded diagnostic plan.',586,75),
  agent('verify','Vision','Verify claims against the supplied evidence and flag uncertainty.',586,305),
  {id:'merge',type:'merge',label:'Merge evidence',x:780,y:190},
  agent('recover','Banner','Suggest a reversible recovery action. Do not perform a live write.',970,190),
  agent('policy','Thor','Check the proposed recovery for safety and authorization requirements. Abstain if unsupported.',970,400),
  {id:'approve',type:'approval',label:'Human approval',x:780,y:400},
  {id:'result',type:'effect',label:'Record result',x:586,y:505}
 ];
 const edges=[['start','prepare'],['prepare','triage'],['triage','diagnose'],['triage','verify'],['diagnose','merge'],['verify','merge'],['merge','recover'],['recover','policy'],['policy','approve'],['approve','result']].map(([from,to],i)=>({id:'advanced'+i,from,to,when:'always'}));
 const graph={nodes,edges};validateDag(graph);return graph;
}
