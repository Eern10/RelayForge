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
  Object.assign(agent,{draft:spec,revision:agent.revision+1});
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
