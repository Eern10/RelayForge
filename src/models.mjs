// No provider receives credentials, write tools or authority to approve.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

export const binary = fileURLToPath(new URL('../data/relay-agent', import.meta.url));
// Provider contract: availability is a capability probe, not proof of successful inference.
export const adapters=Object.freeze({
  apple:Object.freeze({name:'Apple Intelligence',capability:'agent',synthetic:false,
    available:()=>process.platform==='darwin' && existsSync(binary), infer:apple}),
  'deterministic-test':Object.freeze({name:'Deterministic test',capability:'agent-test',synthetic:true,
    available:env=>env.RELAY_TEST_PROVIDER==='1' && env.NODE_ENV!=='production',infer:deterministicTest})
});
export function modelCapabilities(env = process.env) {
  return Object.values(adapters).filter(p=>p.available(env)).map(p=>p.capability);
}

function apple({ task, evidence, agent, reserve }) {
  if (!modelCapabilities().includes('agent')) throw Error('Model unavailable');
  const role = agent ? '[' + agent + (reserve ? ' / standby: independently verify' : ' / primary') + '] ' : '';
  return new Promise((resolve, reject) => {
    const child = execFile(binary, [], {
      timeout: 90000, killSignal: 'SIGKILL', maxBuffer: 65536, env: { PATH: '/usr/bin:/bin' }
    }, (err, out) => err || !out.trim() ? reject(Error('Model unavailable')) : resolve(out.trim().slice(0,3000)));
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify({ task: role + task, evidence }));
  });
}

function deterministicTest(input) {
  if (process.env.RELAY_TEST_PROVIDER !== '1') throw Error('Model unavailable');
  if (process.env.RELAY_TEST_PRIMARY_FAILURE === '1' && !input.reserve && !input.preview) throw Error('Model unavailable');
  const { priority, values, memory = [] } = JSON.parse(input.evidence);
  return '[DETERMINISTIC TEST] ' + input.agent + ' · ' + priority + ' · inputs=' + values.length + ' · memory=' + memory.length;
}

export async function inferModel(input) {
  const provider=input.provider??'apple';
  if(!Object.hasOwn(adapters,provider)||!adapters[provider].available(process.env))throw Error('Model unavailable');
  const {task,evidence,agent,reserve}=input;
  if(typeof task!=='string'||!task.trim()||task.length>600||typeof evidence!=='string'||Buffer.byteLength(evidence)>20000)
    throw Error('Invalid model input');
  const answer=await adapters[provider].infer({task,evidence,agent,reserve:!!reserve,preview:input.preview===true});
  if(typeof answer!=='string'||!answer.trim()||answer.length>3000)throw Error('Response invalid');
  return answer;
}

// Dedicated structured Apple path, with no tools or credential-bearing environment.
export function inferMail({evidence}){
 const file=fileURLToPath(new URL('../data/mail-classifier',import.meta.url));
 if(process.platform!=='darwin'||!existsSync(file)||Buffer.byteLength(evidence)>20000)throw Error('Mail model unavailable');
 return new Promise((resolve,reject)=>{
 const child=execFile(file,[],{timeout:45000,killSignal:'SIGKILL',maxBuffer:8192,env:{PATH:'/usr/bin:/bin'}},(error,out)=>error?reject(Error('Mail model unavailable')):resolve(out.trim()));
 child.stdin.on('error',()=>{});child.stdin.end(evidence)
 })
}
