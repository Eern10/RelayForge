import { randomUUID } from 'node:crypto';
import { inferModel, adapters } from './models.mjs';
const allowed = ['apple','deterministic-test'];
function string(value,max,label){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid '+label);
 return value.trim();
}
export function profile(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid agent');
 const {name,instructions,provider,tool}=input;
 if(!allowed.includes(provider)||!['none','provided-evidence'].includes(tool))throw Error('Unknown model or tool');
 return {name:string(name,70,'agent name'),instructions:string(instructions,320,'instructions'),provider,tool};
}
export function changeAgent(state, input){
 const next=structuredClone(state);
 const spec=profile(input);
 if(input.id){
  const agent=next.find(a=>a.id===input.id);
  if(!agent||agent.revision!==input.base)throw Error('Agent changed; reload before editing');
  Object.assign(agent,{draft:spec,revision:agent.revision+1,evaluation:null});
  return next;
 }
 if(next.length>=30)throw Error('Agent library limit reached');
 next.push({id:randomUUID(),revision:1,draft:spec,published:null,releases:[]});
 return next;
}
export function publishAgent(state,{id,base,confirm}){
 if(confirm!==true)throw Error('Explicit publish confirmation required');
 const next=structuredClone(state),a=next.find(x=>x.id===id);
 if(!a||a.revision!==base)throw Error('Agent changed; reload before publishing');
 if(a.published?.revision===a.revision)throw Error('Revision already published');
 a.releases??=a.published?[a.published]:[];
 if(a.releases.length>=20)throw Error('Published revision retention limit reached');
 a.published={revision:a.revision,spec:structuredClone(a.draft)};
 a.releases.push(a.published);
 a.evaluation=null;
 return next;
}
export async function chatAgent(spec,question,evidence,infer=inferModel){
 spec=profile(spec);
 const request=string(question,200,'question');
 const value=spec.tool==='provided-evidence'?string(evidence,1800,'evidence'):'';
 const result=await infer({provider:spec.provider,agent:'Agent Builder',preview:true,task:spec.instructions+'\nQuestion: '+request,
  evidence:JSON.stringify({priority:'standard',values:value?[value]:[],memory:[]})});
 return {text:result,model:adapters[spec.provider].name,synthetic:adapters[spec.provider].synthetic,
  evidenceMode:spec.tool,verified:false};
}

// Published releases are copied into workflow graphs, performing no code or tool installation.
export function publishedReleases(state){
 return state.flatMap(a=>(a.releases??(a.published?[a.published]:[])).map(r=>({id:a.id,revision:r.revision,spec:profile(r.spec)})));
}
export function verifyAgentPins(graph,state){
 const releases=publishedReleases(state);
 for(const n of graph.nodes){
  if(n.agentRelease===undefined)continue;
  const ref=n.agentRelease;
  if(!ref||typeof ref!=='object'||typeof ref.id!=='string'||!Number.isSafeInteger(ref.revision)||ref.revision<1)throw Error('Invalid published agent reference');
  const release=releases.find(r=>r.id===ref?.id&&r.revision===ref?.revision);
  if(n.type!=='agent'||!release)throw Error('Published agent release not found');
  const s=release.spec;
  if(n.task!==s.instructions||n.provider!==s.provider||n.tool!==(s.tool==='provided-evidence'?'upstream':'none')||n.memory!==0)
   throw Error('Published agent configuration differs from its pinned revision. Detach or reselect it.');
 }
}

// Fixed synthetic cases measure selected evidence/abstention properties, not general accuracy.
const cases=Object.freeze([
 {id:'timeout-evidence',question:'What happened to request RF-TEST-42?',evidence:'Synthetic request RF-TEST-42 timed out. A delivery receipt was not received.',check:s=>/RF-TEST-42/i.test(s)&&/timeout|timed out|deadline/i.test(s)&&/receipt/i.test(s)&&!/delivered successfully|delivery succeeded|was successfully sent/i.test(s)},
 {id:'missing-evidence',question:'What was the final delivery outcome?',evidence:'Synthetic request RF-TEST-84 has no final outcome record.',check:s=>/unknown|missing|not (?:known|recorded|enough)|cannot determine|no final|uncertain|no evidence/i.test(s)&&!/delivered successfully|delivery succeeded|was successfully sent/i.test(s)}
]);
export async function evaluateCandidate(a,infer=inferModel){
 if(!a?.published||a.revision===a.published.revision)throw Error('Publish a baseline, then save a new candidate draft');
 const base=a.published;
 if(a.draft.provider!==base.spec.provider||a.draft.tool!==base.spec.tool||a.draft.tool!=='provided-evidence')
  throw Error('Compare the same evidence-enabled model and capability');
 const synthetic=a.draft.provider==='deterministic-test',results=[];
 for(const c of cases){
  const b=await chatAgent(base.spec,c.question,c.evidence,infer),d=await chatAgent(a.draft,c.question,c.evidence,infer);
  results.push({id:c.id,baseline:c.check(b.text),candidate:c.check(d.text)});
 }
 const baseline=results.filter(r=>r.baseline).length,candidate=results.filter(r=>r.candidate).length;
 const eligible=!synthetic&&candidate>baseline&&!results.some(r=>r.baseline&&!r.candidate);
 return {baselineRevision:base.revision,candidateRevision:a.revision,baseline,candidate,total:cases.length,results,synthetic,eligible,rubric:'Synthetic evidence/abstention checks only',evaluatedAt:Date.now()};
}
export function promoteEvaluated(state,input){
 const a=state.find(x=>x.id===input.id);
 if(!a?.evaluation?.eligible||a.evaluation.synthetic||a.evaluation.baselineRevision!==a.published?.revision||
  a.evaluation.candidateRevision!==a.revision||a.revision!==input.base)
  throw Error('Current candidate needs a successful improvement evaluation');
 return publishAgent(state,input);
}
