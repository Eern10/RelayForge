import {validateDag} from '../public/dag.mjs';
import {audit} from './governance.mjs';
export function settings(env){
  const stage=env.RELAY_STAGE||env.NODE_ENV||'development';
  if(!['development','staging','production','test'].includes(stage))throw Error('Invalid deployment stage');
  if(env.NODE_ENV==='production'&&stage!=='production')throw Error('Production cannot downgrade');
  if(stage==='production' && (env.NODE_ENV!=='production'||env.RELAY_TEST_PROVIDER||env.RELAY_FIXTURE||env.RELAY_ISOLATED_TEST))
    throw Error('Production requires hardened configuration without test overrides');
  if(stage==='staging' && (!env.RELAY_WORKSPACE||!env.RELAY_DB||!env.RELAY_DB.endsWith('.staging.sqlite')||env.RELAY_PG_HOST||env.RELAY_PG_URL))
    throw Error('Use a named staging workspace and separate .staging.sqlite database');
  if(env.RELAY_WORKSPACE&&!/^[a-zA-Z0-9_-]{2,64}$/.test(env.RELAY_WORKSPACE))throw Error('Invalid workspace identifier');
  for(const [key,min,max] of [['PORT',0,65535],['RELAY_POOL_PORT',0,65535],['RELAY_WORKERS',0,16],['RELAY_MAX_ACTIVE',1,100000]]){
    if(env[key]!==undefined&&(!/^\d+$/.test(env[key])||Number(env[key])<min||Number(env[key])>max))throw Error('Invalid '+key);
  }
  return stage;
}

export function compareGraphs(from,to){
  validateDag(from);validateDag(to);
  const changes=[];
  for(const group of ['nodes','edges']){
    const left=new Map(from[group].map(x=>[x.id,x])),right=new Map(to[group].map(x=>[x.id,x]));
    for(const id of new Set([...left.keys(),...right.keys()])){
      const a=left.get(id),b=right.get(id);
      if(!a||!b)changes.push({group,id,kind:a?'removed':'added'});
      else{
        const keys=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));
        if(keys.length)changes.push({group,id,kind:'changed',fields:keys});
      }
    }
    if(from[group].map(x=>x.id).join('|')!==to[group].map(x=>x.id).join('|'))changes.push({group,kind:'order or membership'});
  }
  return changes;
}

export async function release({db,versions,get,put},input,actor){
  const {base,target,confirm,action,published}=input;
  if(confirm!==true || !Number.isSafeInteger(target)||!['promote','rollback','restore-draft'].includes(action))throw Error('Confirm a valid version action');
  await versions.check(base);
  const current=await get('published',null);
  if(current!==published)throw Error('Publication changed. Refresh first.');
  const {graph}=await versions.read(target);
  validateDag(graph);
  if(action==='restore-draft'){
    const result=await versions.save(graph,base);
    await put('dag_graph',graph);
    await audit(db,actor,'workflow.restore-draft',target+' as '+result.id);
    return {draft:result.id,published:current};
  }
  if(action==='promote'&&target!==base)throw Error('Promote the current draft only');
  if(action==='rollback'&&(!current||target>=current))throw Error('Select an older published snapshot');
  if(action==='rollback'&&!await db.prepare("SELECT event FROM rf_audit WHERE action='workflow.publish' AND subject=? LIMIT 1").get(String(target)))
    throw Error('No prior publication recorded for that revision');
  if(current)await audit(db,actor,'workflow.publish',String(current));
  await put('published',target);
  await audit(db,actor,'workflow.'+action,String(target));
  await audit(db,actor,'workflow.publish',String(target));
  return {draft:base,published:target};
}
