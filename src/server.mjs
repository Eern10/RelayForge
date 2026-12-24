import {initInbox,ingestThread,inboxResults} from './inbox-triage.mjs';
import {fixtures as inboxFixtures} from './inbox-fixtures.mjs';
import {changeAgent,publishAgent,chatAgent,publishedReleases,verifyAgentPins,evaluateCandidate,promoteEvaluated} from './agent-library.mjs';
import {summarize} from './analytics.mjs';
import {adapters} from './models.mjs';
import {compareGraphs,release,settings} from './release.mjs';
import {cancel,retention,readiness,operationalLog} from './operations.mjs';
import {install,governance,permitted,audit} from './governance.mjs';
import { beginOAuth, connectionStatus } from './oauth.mjs';
import { initialPolicyState, activeRevision, proposeRevision, promoteRevision, rollbackRevision } from './improvement.mjs';
import { monitor, prometheus, canary } from './monitor.mjs';
import { accessPolicy } from './access.mjs';
import { dispatcher } from './outbox.mjs';
import {humanGmailReview,approveHumanGmail} from './human-write.mjs';
import {listAttachments,validateMailAttachments,prepareMailReview} from './attachments.mjs';
import { providers, vault } from './providers.mjs';
import { notifyWorkers } from './worker-wakeup.mjs';
import { workerServer } from './transport.mjs';
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { configureSchedule, scheduler, queue } from './queue.mjs';
import { workflowStore } from './versions.mjs';
import { createServer } from 'node:http';
import { httpOptions, responseHeaders, checkDeclaredSize, readJson, InputError, ingressLimiter } from './http-security.mjs';
import { readFileSync, mkdirSync, existsSync, lstatSync } from 'node:fs';
import { admissionWriter } from './admission.mjs';
import { database, isSqliteBusy } from './database.mjs';
import {
  BASE_GRAPH,
  newRun,
  advance,
  repair,
  validateGraph,
  benchmark,
  proposal,
  distill,
  ground,
  infer,
  mcp,
} from '../public/core.mjs';
import { DEFAULT_DAG, validateDag, createDagRun, stepDag, decideDag, completeMailIntake } from '../public/dag.mjs';
process.umask(0o077);
const stage=settings(process.env);
const allows = accessPolicy(process.env);
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
const { db, tx, contention, writable = async () => true, lead, clock, owns, instance, mode, health } = await database();
if(mode==='sqlite' && db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='revisions'").get()
    && !db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rf_space'").get()){
  db.close();
  throw Error('Existing workspace. Stop all writers, run npm run backup and then npm run schema:apply before startup.');
}
const workspace=await install({db,tx});
const members=governance({db,tx},workspace);
const disposable=process.env.PORT==='0' && !process.env.RELAY_PUBLIC_ORIGIN &&
  (process.env.RELAY_ISOLATED_TEST==='1'||(process.env.RELAY_FIXTURE==='1' && process.env.RELAY_DB?.startsWith(process.env.HOME+'/')));
const managed=mode==='sqlite' && !process.env.RELAY_ADMIN_PASSWORD && (!disposable || process.env.RELAY_MANAGED==='1');
await tx(() =>
  db.exec(
    'CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, state TEXT NOT NULL, created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS dag_runs(id TEXT PRIMARY KEY, state TEXT NOT NULL, created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS prefs(key TEXT PRIMARY KEY, value TEXT NOT NULL);',
  ),
);
await tx(()=>initInbox(db));
const get = async (key, fallback) => {
  const x = await db.prepare('SELECT value FROM prefs WHERE key=?').get(key);
  return x ? JSON.parse(x.value) : fallback;
};
const put = (key, value) =>
  db
    .prepare('INSERT INTO prefs VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, JSON.stringify(value));
const loadPolicy = async () => {
  const rows=await db.prepare("SELECT key,value FROM prefs WHERE key IN ('policy_history','policy')").all();
  const values=Object.fromEntries(rows.map(r=>[r.key,JSON.parse(r.value)]));
  return values.policy_history || initialPolicyState(values.policy||'v1');
};
const savePolicy = async (state) => { await audit(db,'owner','policy.'+state.audit.at(-1).action,state.active); await put('policy_history',state); await put('policy',state.active); return state; };
const save = (r) =>
  db
    .prepare('INSERT INTO runs VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state')
    .run(r.id, JSON.stringify(r), r.created);
const list = async () =>
  (await db.prepare('SELECT state FROM runs ORDER BY created DESC LIMIT 100').all()).map((x) =>
    JSON.parse(x.state),
  );
const find = async (id) => {
  const x = await db.prepare('SELECT state FROM runs WHERE id=?').get(id);
  return x && JSON.parse(x.state);
};
const saveDag = async r=>{
  await db.prepare('INSERT INTO dag_runs VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state')
    .run(r.id,JSON.stringify(r),r.created);
  operationalLog('run.checkpoint',r.id,r.status);
};
const listDag = async () =>
  (await db.prepare('SELECT state FROM dag_runs ORDER BY created DESC LIMIT 50').all()).map((x) =>
    JSON.parse(x.state),
  );
const findDag = async (id) => {
  const x = await db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id);
  return x && JSON.parse(x.state);
};
const { versions, store, jobs } = await tx(async () => {
  const versions = await workflowStore(db, await get('dag_graph', DEFAULT_DAG));
  await db.exec("CREATE INDEX IF NOT EXISTS run_status ON dag_runs(json_extract(state,'$.status'),created)");
  await db.exec(
    "CREATE INDEX IF NOT EXISTS active_runs ON dag_runs(created) WHERE json_extract(state,'$.status') NOT IN ('failed','succeeded','cancelled')",
  );
  return { versions, store: await vault(db), jobs: await queue({ db, saveDag, findDag }) };
});
let mailModule;
async function mailOperations(){
 if(mode!=='sqlite'||(!managed&&!disposable)||process.env.LANGCHAIN_TRACING_V2==='true'||process.env.LANGSMITH_TRACING==='true')throw Error('Use local private mail mode');
 return mailModule??=import('./mail-service.mjs').then(({mailService})=>mailService({db,tx,workspace,store,findDag,saveDag,fixture:disposable}));
}
const dispatch = dispatcher({ db, tx, findDag, saveDag, store, clock, owns,allowMail:async r=>(await mailOperations()).allowMail(r),preflight:async r=>(await mailOperations()).preflight(r) });
const active = db.prepare(
  "SELECT (SELECT count(*) FROM dag_runs WHERE json_extract(state,'$.status') NOT IN ('failed','succeeded','cancelled')) + (SELECT count(*) FROM runs WHERE json_extract(state,'$.status') NOT IN ('failed','succeeded','cancelled')) AS n",
);
const capacity = Number(process.env.RELAY_MAX_ACTIVE || 500);
if (!Number.isSafeInteger(capacity) || capacity < 1) throw Error('Invalid queue limit');

await tx(() => db.exec('CREATE INDEX IF NOT EXISTS dag_recent ON dag_runs(created)'));
const admit = admissionWriter({ mode, db, tx });
const overload = { capacity_rejections_total: 0 };
const snapshot = monitor({ db, mode, instance, clock, health, jobs, capacity });
const workerToken = process.env.RELAY_WORKER_TOKEN || randomBytes(32).toString('hex');
const count = Number(process.env.RELAY_WORKERS ?? 2);
if (workerToken.length < 32 || !Number.isInteger(count) || count < 0 || count > 16)
  throw Error('Use a worker token of at least 32 characters and 0–16 workers');
const workers = new Set();
// Bind automatically spawned single-host SQLite workers to unique credentials.
// Standalone/cluster workers retain their separately configured transport profile.
const localWorkerIdentities = mode==='sqlite' && !process.env.RELAY_PUBLIC_ORIGIN &&
  process.env.RELAY_CLUSTER!=='1' && count>0 ? new Map() : null;
let stopping = false;
function launch() {
  if (stopping) return;
  const workerId='worker-'+randomBytes(8).toString('hex');
  const credential=localWorkerIdentities?randomBytes(32).toString('hex'):workerToken;
  if(localWorkerIdentities)localWorkerIdentities.set(credential,workerId);
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    RELAY_PORT: String(pool.address().port),
    RELAY_WORKER_TOKEN: credential,
    RELAY_WORKER_ID: workerId,
  };
  if (process.env.RELAY_GITHUB_TOKEN) env.RELAY_GITHUB_TOKEN = process.env.RELAY_GITHUB_TOKEN;
  if (process.env.RELAY_ISOLATED_TEST === "1") env.RELAY_ISOLATED_TEST = "1";
  if (process.env.RELAY_TEST_PROVIDER === '1') {
    env.RELAY_TEST_PROVIDER = '1';
    if (process.env.RELAY_TEST_PRIMARY_FAILURE === '1') env.RELAY_TEST_PRIMARY_FAILURE = '1';
  }
  const child = fork(new URL('./worker.mjs', import.meta.url), [], { env, execArgv: [] });
  workers.add(child);
  child.on('exit', () => {
    workers.delete(child);
    const bound = localWorkerIdentities?.delete(credential);
    if (stopping) return;
    setTimeout(launch, 2000);
    // Only this supervisor can attest to the death of a uniquely bound child.
    // A shared remote listener could also claim work under the same worker ID.
    if (bound && !remote) {
      tx(async () => jobs.localExit(workerId, await clock()))
        .catch(() => console.error('Worker exit cleanup failed. Normal lease expiry still applies.'));
    }
  });
}
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/product.css': ['product.css', 'text/css; charset=utf-8'],
  '/monitor.mjs': ['monitor.mjs', 'text/javascript; charset=utf-8'],
  '/agent-builder.mjs': ['agent-builder.mjs', 'text/javascript; charset=utf-8'],
  '/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/core.mjs': ['core.mjs', 'text/javascript; charset=utf-8'],
  '/mail.mjs':['mail.mjs','text/javascript; charset=utf-8'],
  '/platform.mjs': ['platform.mjs','text/javascript; charset=utf-8'],
  '/connections.mjs': ['connections.mjs','text/javascript; charset=utf-8'],
  '/team.mjs': ['team.mjs', 'text/javascript; charset=utf-8'],
  '/dag.mjs': ['dag.mjs', 'text/javascript; charset=utf-8'],
  '/dag-ui.mjs': ['dag-ui.mjs', 'text/javascript; charset=utf-8'],
};
const headers = responseHeaders(Boolean(process.env.RELAY_PUBLIC_ORIGIN));
function json(res, status, v) {
  res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(v));
}
const body=readJson;
const pairLimit=ingressLimiter({limit:10});
const hookLimit=ingressLimiter({limit:600});
const agentChatLimit=ingressLimiter({limit:8});
let agentChatBusy=false;
function limitRequest(req,res,limiter){
  const result=limiter(req.socket.remoteAddress || 'unknown');
  if(result.allowed)return true;
  res.setHeader('Retry-After',String(result.retryAfter));
  res.setHeader('Connection','close');
  req.resume();
  json(res,429,{error:'Too many requests. Try again later.'});
  return false;
}
const publicOrigin = process.env.RELAY_PUBLIC_ORIGIN;
if (process.env.RELAY_CLUSTER === '1' && process.env.NODE_ENV === 'production' && !publicOrigin)
  throw Error('Set RELAY_PUBLIC_ORIGIN for the cluster ingress');
if (
  publicOrigin &&
  (!publicOrigin.startsWith('https://') ||
    new URL(publicOrigin).origin !== publicOrigin ||
    !process.env.RELAY_ADMIN_PASSWORD)
)
  throw Error('Use a protected HTTPS origin');
let pendingAuth;
const localAuth = !publicOrigin && mode === 'sqlite' && process.env.RELAY_ISOLATED_TEST !== '1';
const server = createServer(httpOptions, async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/livez') return json(res, 200, { live: true });
    if (req.method === 'GET' && req.url === '/readyz') {
      try {
        const h=await health(), storage=await writable();
        const waiting=await db.prepare("SELECT id FROM dag_runs WHERE json_extract(state,'$.status')='waiting_worker' LIMIT 1").get();
        const status=readiness({storage,leader:h.elected!==false,workers:(await jobs.online(await clock())).length,waiting:!!waiting,stopping});
        return json(res,status.ready?200:503,status);
      } catch {
        return json(res, 503, { ready: false });
      }
    }
    if (req.method === 'GET' && req.url === '/metrics') {
      if (!allows('/metrics', req.headers.authorization))
        return json(res, 401, { error: 'Metrics token required' });
      const text = prometheus(await snapshot(), { ...overload, ...contention });
      res.writeHead(200, { ...headers, 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
      return res.end(text);
    }
    if (
      publicOrigin
        ? ![new URL(publicOrigin).host, '127.0.0.1:' + server.address().port].includes(req.headers.host) ||
          (req.headers.origin && req.headers.origin !== publicOrigin)
        : ![
            '127.0.0.1:' + server.address().port,
            'localhost:' + server.address().port,
            'relayforge.localhost:' + server.address().port,
          ].includes(req.headers.host) ||
          (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
    )
      return json(res, 403, { error: 'Local requests only' });
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    checkDeclaredSize(req);
    if(req.method==='POST' && path==='/api/pair' && !limitRequest(req,res,pairLimit))return;
    if(req.method==='POST' && path==='/hooks/admissions' && !limitRequest(req,res,hookLimit))return;
    const machine=path==='/hooks/admissions'||path.startsWith('/api/canary');
    const localOrigin=req.headers.origin==='http://'+req.headers.host;
    if(managed && machine && path==='/hooks/admissions' && !process.env.RELAY_WEBHOOK_TOKEN)
      return json(res,403,{error:'Configure a webhook token first'});
    if(managed && req.method==='GET' && Object.hasOwn(files,path)){
      const [file,type]=files[path];
      res.writeHead(200,{...headers,'Content-Type':type});
      return res.end(readFileSync(new URL('../public/'+file,import.meta.url)));
    }
    let actor={name:'owner',role:'owner'};
    if(managed && !machine){
      if(req.method!=='GET' && (!localOrigin || req.headers['content-type']?.split(';')[0]!=='application/json'))
        return json(res,403,{error:'Same-origin JSON request required'});
      actor=await members.session(req);
      if(!actor && path==='/api/pair' && req.method==='POST'){
        await body(req);
        return json(res,200,await members.challenge(req,res));
      }
      if(!actor && path==='/api/session' && req.method==='GET')return json(res,200,{paired:false});
      if(!actor)return json(res,401,{error:'Approve this local browser first'});
      if((req.headers['x-relay-workspace'] && req.headers['x-relay-workspace']!==workspace)|| !permitted(actor.role,req.method,path))
        return json(res,403,{error:'Workspace permission denied'});
    }
    if (req.method === 'GET' && path === '/api/health' && allows(path, req.headers.authorization)) {
      const counts = await db
        .prepare(
          "SELECT json_extract(state,'$.status') AS status,count(*) AS total FROM dag_runs GROUP BY status",
        )
        .all();
      return json(res, 200, {
        mode,
        instance,
        ...(await health()),
        workers: (await jobs.online(await clock())).length,
        capacity,
        active: (await active.get()).n,
        counts,
      });
    }
    if (!allows(path, req.headers.authorization)) {
      if (path !== '/hooks/admissions') res.setHeader('WWW-Authenticate', 'Basic realm="RelayForge"');
      return json(res, 401, { error: 'Authentication required' });
    }
    if(path.startsWith('/api/agent-library')){
      if(actor.role!=='owner')return json(res,403,{error:'Owner access required'});
      const library=()=>get('agent_library',[]);
      if(req.method==='GET'&&path==='/api/agent-library')return json(res,200,await library());
      if(req.method==='POST'&&path==='/api/agent-library/save'){
        const input=await body(req);
        return json(res,200,await tx(async()=>{const next=changeAgent(await library(),input);await put('agent_library',next);await audit(db,actor.name,'agent.draft.saved',input.id||next.at(-1).id);return next;}));
      }
      if(req.method==='POST'&&path==='/api/agent-library/publish'){
        const input=await body(req);
        return json(res,200,await tx(async()=>{const next=publishAgent(await library(),input);await put('agent_library',next);await audit(db,actor.name,'agent.version.published',input.id);return next;}));
      }
      if(req.method==='POST'&&path==='/api/agent-library/evaluate'){
        if(!limitRequest(req,res,agentChatLimit))return;
        const {id,base}=await body(req);
        if(agentChatBusy)return json(res,429,{error:'Another local agent test is running'});
        agentChatBusy=true;
        try{
          const a=(await library()).find(x=>x.id===id);
          if(!a||a.revision!==base)throw Error('Agent changed; reload before evaluating');
          const evaluation=await evaluateCandidate(a);
          const next=await tx(async()=>{const rows=await library(),current=rows.find(x=>x.id===id);
           if(!current||current.revision!==base||current.published?.revision!==evaluation.baselineRevision)throw Error('Agent changed during evaluation');
           current.evaluation=evaluation;await put('agent_library',rows);await audit(db,actor.name,'agent.candidate.evaluated',id);return rows;
          });return json(res,200,next);
        }finally{agentChatBusy=false;}
      }
      if(req.method==='POST'&&path==='/api/agent-library/promote'){
        const input=await body(req);
        return json(res,200,await tx(async()=>{const next=promoteEvaluated(await library(),input);await put('agent_library',next);await audit(db,actor.name,'agent.candidate.promoted',input.id);return next;}));
      }
      if(req.method==='POST'&&path==='/api/agent-library/test'){
        if(!limitRequest(req,res,agentChatLimit))return;
        if(agentChatBusy)return json(res,429,{error:'Another local agent test is running'});
        const {spec,question,evidence}=await body(req);
        if(agentChatBusy)return json(res,429,{error:'Another local agent test is running'});
        agentChatBusy=true;
        try{return json(res,200,await chatAgent(spec,question,evidence));}finally{agentChatBusy=false;}
      }
    }
    if(req.method==='GET'&&path==='/api/operations'){
      const duplicates=await db.prepare("SELECT count(*) n FROM rf_audit WHERE action='run.deduplicated'").get();
      return json(res,200,{...summarize(await listDag(),duplicates.n,await clock()),monitor:await snapshot()});
    }
    if(req.method==='GET'&&path==='/api/ledger')return json(res,200,await db.prepare('SELECT run,node,status,updated FROM rf_effects ORDER BY updated DESC LIMIT 50').all());
    const stopRun=path.match(/^\/api\/dag\/run\/([a-f0-9-]{36})\/cancel$/);
    if(req.method==='POST'&&stopRun){
      if((await body(req)).confirm!==true)throw Error('Confirm cancellation');
      return json(res,200,await tx(async()=>cancel({db,findDag,saveDag},stopRun[1],actor.name,await clock())));
    }
    if(req.method==='POST'&&path==='/api/admin/retention'){
      const {days,confirm,batch}=await body(req);
      const result=await tx(async()=>{
        const result=await retention(db,days,await clock(),confirm===true,batch);
        if(result.applied)await audit(db,actor.name,'retention.apply',String(result.eligible));
        return result;
      });
      return json(res,200,result);
    }
    if(req.method==='GET'&&path==='/api/session')return json(res,200,{paired:true,managed,workspace,...actor});
    if(req.method==='POST'&&path==='/api/logout'&&managed){await members.logout(req,res);return json(res,200,{ok:true})}
    if(req.method==='GET'&&path==='/api/admin')return json(res,200,await members.list());
    if(req.method==='POST'&&path==='/api/admin/member'){
      if(!managed)return json(res,403,{error:'Browser roles require managed local mode'});
      const {name,role}=await body(req);await members.change(name,role,actor.name);
      return json(res,200,{ok:true});
    }
    const record=(action,subject='')=>audit(db,actor.name,action,subject);
    if (req.method==='GET' && path==='/api/instance'){
      const m=await snapshot();
      const services=await connectionStatus(store);
      return json(res,200,{version:JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version,
        mode,workers:m.workers.length,alerts:m.alerts,storage:m.database.readonly==='off'?'writable':'read-only',
        models:Object.values(adapters).map(p=>({name:p.name,synthetic:p.synthetic,
          workers:m.workers.filter(w=>w.capabilities.includes(p.capability)).length})),
        providers:services.map(({provider,status})=>({provider,status})),environment:stage});
    }
    if(req.method==='POST' && path==='/api/connections/manage'){
      if(!localAuth || req.headers.origin !== 'http://'+req.headers.host)return json(res,403,{error:'Local operator required'});
      const {provider,reference,action,confirm}=await body(req);
      if(action!=='test' && confirm!==true)throw Error('Confirmation required');
      const result=await store.manage(provider,reference,action);
      await tx(()=>record('credential.'+action,provider));
      return json(res,200,result);
    }
    if(req.method==='GET'&&path==='/api/local-mail-draft'){
      if(actor.role!=='owner'||!localAuth&&!disposable)return json(res,403,{error:'Local Owner only'});
      if(disposable)return json(res,200,{draft:null});
      const file=new URL('../data/mail-review-draft.json',import.meta.url);
      if(!existsSync(file))return json(res,200,{draft:null});
      const st=lstatSync(file);
      if(!st.isFile()||st.mode&0o077||st.size>16000)return json(res,403,{error:'Private draft file unavailable'});
      const draft=JSON.parse(readFileSync(file,'utf8'));
      return json(res,200,{draft});
    }
    if(req.method==='GET'&&path==='/api/mail-attachments'){
      if(actor.role!=='owner'||!localAuth&&!disposable)return json(res,403,{error:'Local Owner only'});
      return json(res,200,{attachments:disposable?[]:listAttachments()});
    }
    if(path.startsWith('/api/mail/')){
      if(actor.role!=='owner'||(!managed&&!disposable))return json(res,403,{error:'Private workspace owner required'});
      const op=path.slice(10);
      if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json')return json(res,405,{error:'Expected JSON POST'});
      const data=await body(req);
      if(!data||Array.isArray(data)||typeof data!=='object')return json(res,400,{error:'Invalid request'});
      if(op==='demo'&&!limitRequest(req,res,agentChatLimit))return;
      try{return json(res,200,await (await mailOperations()).handle(op,data,data.source))}
      catch{return json(res,400,{error:'Mail operation declined. Check local permissions, input, pilot scope or current review status.'})}
    }
    if(path.startsWith('/api/inbox-triage')){
      if(actor.role!=='owner'||(!localAuth&&!disposable))return json(res,403,{error:'Local Owner only'});
      if(req.method==='GET'&&path==='/api/inbox-triage')return json(res,200,{results:await inboxResults(db),liveInbox:false});
      if(req.method==='POST'&&path==='/api/inbox-triage/analyze'){
        if(!limitRequest(req,res,agentChatLimit))return;
        const input=await body(req);
        if(agentChatBusy)return json(res,429,{error:'Another local model test is running'});
        agentChatBusy=true;
        try{return json(res,200,await ingestThread({db,tx},input.thread,{useModel:input.useModel===true},actor.name));}
        finally{agentChatBusy=false;}
      }
      if(req.method==='POST'&&path==='/api/inbox-triage/benchmark'){
        if(!limitRequest(req,res,agentChatLimit))return;
        const {baseline}=await import('./inbox-triage.mjs');
        const results=inboxFixtures.map(({thread,expected})=>{const r=baseline(thread);return {id:r.messageId,category:r.category,department:r.department,priority:r.priority,status:r.status,passed:r.category===expected.category&&r.priority>=expected.minPriority&&(!expected.intent||r.intent===expected.intent)};});
        return json(res,200,{total:results.length,passed:results.filter(r=>r.passed).length,results,synthetic:true});
      }
      return json(res,404,{error:'Unknown inbox triage route'});
    }
    if (req.method === 'GET' && path === '/api/connections') {
      return json(res,200,{localAuth,services:await connectionStatus(store),pending:pendingAuth?.provider});
    }
    if (req.method === 'POST' && path === '/api/connections/start') {
      if (!localAuth || stopping || req.headers.origin !== 'http://' + req.headers.host)
        return json(res,403,{error:'Start from the local Command Centre.'});
      const {provider}=await body(req);
      if (!Object.hasOwn(providers,provider)) throw Error('Unknown connection');
      if (pendingAuth) return json(res,409,{error:'Finish the current connection or wait five minutes.'});
      pendingAuth={provider};
      try {
        const auth=await beginOAuth(provider,store);
        pendingAuth.close=auth.close;
        auth.done.then(result=>{pendingAuth=undefined;return tx(()=>record('credential.'+result,provider))}).catch(()=>console.error('Credential audit unavailable'));
        return json(res,200,{url:auth.url});
      } catch {
        pendingAuth=undefined;
        throw Error('Check the OAuth settings and ensure port 4175 is free.');
      }
    }
    if (req.method === 'GET' && path === '/api/monitor') return json(res, 200, await snapshot());
    if (req.method === 'POST' && path === '/api/canary') {
      const key = req.headers['idempotency-key'];
      if (!key || !/^[a-z0-9-]{12,64}$/.test(key)) throw Error('Invalid probe identifier');
      const result = await admit(async () => {
        const prior = await versions.prior('probe:' + key);
        if (prior) return { id: prior, duplicate: true };
        if ((await active.get()).n >= Math.ceil(capacity * 0.75)) throw Error('Run capacity reached');
        const r = canary(await clock());
        await saveDag(r);
        await versions.remember('probe:' + key, r.id);
        return { id: r.id, duplicate: false };
      });
      if (!result.duplicate) requestTick();
      return json(res, result.duplicate ? 200 : 201, result);
    }
    if (req.method === 'GET' && /^\/api\/canary\/[a-f0-9-]{36}$/.test(path)) {
      const r = await findDag(path.split('/').pop());
      if (r?.source !== 'canary') return json(res, 404, { error: 'Probe not found' });
      return json(res, 200, { id: r.id, status: r.status });
    }
    if (req.method === 'POST' && path === '/api/dag/schedule') {
      const input = await body(req);
      const schedule = await tx(async () => {
        const value = await configureSchedule(input, versions, await clock());
        await put('schedule', value);
        return value;
      });
      return json(res, 200, { schedule });
    }
    if (req.method === 'GET' && Object.hasOwn(files, path)) {
      const [file, type] = files[path];
      res.writeHead(200, { ...headers, 'Content-Type': type });
      return res.end(readFileSync(new URL('../public/' + file, import.meta.url)));
    }
    if (req.method === 'GET' && path === '/api/dag') {
      const { id, graph } = await versions.read();
      const runs=(await listDag()).filter(r=>actor.role==='owner'||(!r.mail&&!r.graph.nodes.some(n=>n.type==='mail_intake')));
      if(actor.role==='owner'&&localAuth&&managed&&!disposable){const binding=await store.binding('gmail');for(const r of runs){try{const review=humanGmailReview(r,binding);if(review)r.humanGmailReview=review;}catch{}}}
      return json(res, 200, {
        canConfirmRecipientReceipt: actor.role==='owner'&&localAuth&&!disposable,
        agentReleases: actor.role==='owner'?publishedReleases(await get('agent_library',[])):[],
        securedHook: !!process.env.RELAY_WEBHOOK_TOKEN,
        connections: actor.role==='owner'?(await db.prepare('SELECT provider FROM oauth ORDER BY provider').all()).map(
          (x) => x.provider,
        ):[],
        schedule: await get('schedule', null),
        workers: await jobs.online(await clock()),
        mode,
        instance,
        ...(await health()),
        version: id,
        graph,
        history: await versions.history(),
        published: await get('published', null),
        runs,
      });
    }
    if(req.method==='POST'&&path==='/api/dag/delivery/confirm-receipt'){
      if(actor.role!=='owner'||!localAuth||disposable)return json(res,403,{error:'Local Owner required'});
      if(!limitRequest(req,res,agentChatLimit))return;
      const {id,node,receipt,confirmed}=await body(req);
      try{
        const {confirmRecipientReceipt}=await import('./mail-delivery.mjs');
        return json(res,200,await confirmRecipientReceipt({db,tx,findDag,saveDag,actor:actor.name,runId:id,node,receipt,confirmed}));
      }catch{return json(res,400,{error:'Receipt acknowledgement unavailable. Select the exact accepted message. No email sent.'});}
    }
    if(req.method==='POST'&&path==='/api/dag/delivery/reconcile'){
      if(actor.role!=='owner'||!localAuth||disposable)return json(res,403,{error:'Local Owner required'});
      if(!limitRequest(req,res,agentChatLimit))return;
      const {id,node}=await body(req);
      try{
        const {reconcileDelivery}=await import('./mail-delivery.mjs');
        return json(res,200,await reconcileDelivery({db,tx,findDag,saveDag,store,account:process.env.RELAY_MAIL_ACCOUNT,actor:actor.name,runId:id,node}));
      }catch{return json(res,400,{error:'Delivery verification unavailable. Check the read-only binding and exact Gmail receipt. No email sent.'});}
    }
    const diff = path.match(/^\/api\/dag\/diff\/(\d+)$/);
    if(req.method==='GET'&&diff){
      const from=await versions.read(Number(diff[1])),to=await versions.read();
      return json(res,200,{from:from.id,to:to.id,changes:compareGraphs(from.graph,to.graph)});
    }
    if(req.method==='POST' && path==='/api/admin/release'){
      const input=await body(req);
      return json(res,200,await tx(()=>release({db,versions,get,put},input,actor.name)));
    }
    const revision = path.match(/^\/api\/dag\/versions\/(\d+)$/);
    if (req.method === 'GET' && revision) return json(res, 200, await versions.read(Number(revision[1])));
    if (req.method === 'POST' && path === '/api/dag/graph') {
      const { graph, base } = await body(req);
      validateDag(graph);
      if(graph.nodes.some(n=>n.type==='mail_intake')&&(!localAuth||actor.role!=='owner'))return json(res,403,{error:'Local Owner only for mailbox intake'});
      if(graph.nodes.some(n=>n.attachment!==undefined||n.requireAttachment!==undefined)){
        if(!localAuth||actor.role!=='owner')return json(res,403,{error:'Local Owner only for attachments'});
        validateMailAttachments(graph);
      }
      const saved = await tx(async () => {
        verifyAgentPins(graph,await get('agent_library',[]));
        const result = await versions.save(graph, base);
        await put('dag_graph', graph);
        await record('workflow.draft',String(result.id));
        return result;
      });
      return json(res, 200, saved);
    }
    if (req.method === 'POST' && path === '/api/dag/publish') {
      const { base, enabled } = await body(req);
      if (typeof enabled !== 'boolean') throw Error('Choose publish or disable.');
      await tx(async () => {
        await versions.check(base);
        if(enabled){const graph=(await versions.read(base)).graph;validateDag(graph);
          if(graph.nodes.some(n=>n.type==='mail_intake'||n.attachment!==undefined||n.requireAttachment))throw Error('Private mailbox or photo workflows cannot be exposed as webhooks.');
        }
        const previous=await get('published',null);
        if(previous)await record('workflow.publish',String(previous));
        await put('published', enabled ? base : null);
        await record(enabled?'workflow.publish':'workflow.unpublish',String(base));
      });
      return json(res, 200, { published: enabled ? base : null });
    }
    if (req.method === 'POST' && (path === '/api/dag/run' || path === '/hooks/admissions')) {
      const input = await body(req);
      const hook = path === '/hooks/admissions';
      const key = req.headers['idempotency-key'];
      if (key !== undefined && !/^[a-zA-Z0-9._-]{1,100}$/.test(key)) throw Error('Invalid event key');
      const event = hook ? key : key && 'manual:' + key;
      if (hook && (!event || !/^[a-zA-Z0-9._-]{1,100}$/.test(event)))
        throw Error(
          'Supply an Idempotency-Key header (1–100 letters, digits, dots, underscores or hyphens).',
        );
      const result = await admit(async () => {
        const version = hook ? await get('published', null) : input.base;
        if (hook && !version) throw Error('Webhook disabled');
        const previous = event && (await versions.prior(event));
        if (previous) {
          const old = await findDag(previous);
          if ((!hook && version !== undefined && version !== old.version) || old.input.priority !== input.priority || old.input.timeout !== (input.timeout ?? false))
            throw Error('Event key already used with different input');
          await audit(db,hook?'webhook':actor.name,'run.deduplicated',old.id);
          return { run: old, duplicate: true };
        }
        if ((await active.get()).n >= capacity) throw Error('Run capacity reached');
        if (!hook && version !== undefined) await versions.check(version);
        const snapshot = await versions.read(version);
        if(snapshot.graph.nodes.some(n=>n.type==='mail_intake')&&(hook||!localAuth||actor.role!=='owner'))throw Error('Private pilot intake requires Local Owner.');
        const run = createDagRun(
          snapshot.graph,
          hook ? { ...input, timeout: input.timeout ?? false } : input,
        );
        run.created = await clock();
        run.version = snapshot.id;
        run.source = hook ? 'webhook' : 'manual';
        await saveDag(run);
        await audit(db,hook?'webhook':actor.name,'run.admitted',run.id);
        if (event) await versions.remember(event, run.id);
        return { run, duplicate: false };
      });
      const { run, duplicate } = result;
      if (!duplicate) requestTick();
      res.setHeader('X-Relay-Run',run.id);
      return json(
        res,
        duplicate ? 200 : 201,
        hook ? { id: run.id, version: run.version, status: run.status, duplicate } : run,
      );
    }
    const dm = path.match(/^\/api\/dag\/run\/([a-f0-9-]+)\/decide$/);
    if (req.method === 'POST' && dm) {
      const { approve,emailProof } = await body(req);
      if(emailProof!==undefined&&(!managed||!localAuth||disposable||actor.role!=='owner'||approve!==true))return json(res,403,{error:'Paired local owner must authorize the exact Gmail payload'});
      const r = await tx(async () => {
        const x = await findDag(dm[1]);
        if (!x) throw Error('Run not found');
        const y=emailProof===undefined?decideDag(x,approve):approveHumanGmail(x,emailProof,await store.binding('gmail'),await clock());
        if(emailProof!==undefined)await record('delivery.approve',x.id);
        await record(approve?'approval.accept':'approval.decline',x.id);
        await saveDag(y);
        return y;
      });
      return json(res, 200, r);
    }
    if (req.method === 'GET' && path === '/api/state')
      return json(res, 200, {
        graph: await get('graph', BASE_GRAPH),
        policy: await get('policy', 'v1'),
        runs: await list(),
      });
    if (req.method === 'POST' && path === '/api/graph') {
      const { graph } = await body(req);
      validateGraph(graph);
      await tx(async()=>{await put('graph',graph);await record('studio.save')});
      return json(res, 200, { graph });
    }
    if (req.method === 'POST' && path === '/api/run') {
      const { scenario } = await body(req);
      const r = await tx(async () => {
        if ((await active.get()).n >= capacity) throw Error('Run capacity reached');
        const policy=activeRevision(await loadPolicy());
        const run=newRun(await get('graph', BASE_GRAPH), scenario,policy.id,policy.rules);
        await save(run); await record('studio.run.admitted',run.id); return run;
      });
      return json(res, 201, r);
    }
    const match = path.match(/^\/api\/run\/([a-f0-9-]+)\/repair$/);
    if (req.method === 'POST' && match) {
      await body(req);
      const r = await tx(async () => {
        const x = await find(match[1]);
        if (!x) throw Error('Run not found');
        if ((await active.get()).n >= capacity) throw Error('Run capacity reached');
        const y = repair(x);
        await save(y);
        await record('studio.run.repaired',y.id);
        return y;
      });
      return json(res, 200, r);
    }
    if (req.method === 'GET' && path === '/api/improvement') return json(res,200,proposeRevision(await loadPolicy()));
    if (req.method === 'POST' && path === '/api/improvement/promote') {
      const {token,approve}=await body(req);
      const state=await tx(async()=>savePolicy(promoteRevision(await loadPolicy(),token,approve)));
      return json(res,200,proposeRevision(state));
    }
    if (req.method === 'POST' && path === '/api/improvement/rollback') {
      const {target,approve}=await body(req);
      const state=await tx(async()=>savePolicy(rollbackRevision(await loadPolicy(),target,approve)));
      return json(res,200,proposeRevision(state));
    }
    if (req.method === 'GET' && path === '/api/benchmark') return json(res, 200, proposal());
    if (req.method === 'POST' && path === '/api/promote') {
      const { approve } = await body(req);
      if (approve !== true || !proposal().eligible)
        throw Error('Explicit approval and improved benchmark required.');
      await tx(async()=>{const state=await loadPolicy();if(state.active!=='v1'||state.audit.length) throw Error('Use versioned improvement lab');await savePolicy({...state,active:'v2',audit:[{at:Date.now(),action:'promote',from:'v1',to:'v2'}]});});
      return json(res, 200, { policy: 'v2' });
    }
    if (req.method === 'POST' && path === '/api/infer') {
      const { text } = await body(req);
      const policy=activeRevision(await loadPolicy());
      const code = infer(text,policy.id,policy.rules);
      return json(res, 200, { code, ...ground(code) });
    }
    if (req.method === 'GET' && path === '/api/distill') return json(res, 200, distill());
    if (req.method === 'POST' && path === '/api/mcp') return json(res, 200, mcp(await body(req)));
    return json(res, 404, { error: 'Not found' });
  } catch (e) {
    if(e instanceof InputError){
      res.setHeader('Connection','close');
      req.resume();
      return json(res,e.status,{error:e.message});
    }
    if (e.code || e.severity) {
      if (isSqliteBusy(e)) res.setHeader('Retry-After', '1');
      return json(res, 503, { error: 'Storage temporarily unavailable' });
    }
    if (e.message === 'Run capacity reached') {
      overload.capacity_rejections_total++;
      res.setHeader('Retry-After', '1');
      return json(res, 429, { error: e.message });
    }
    return json(res, 400, {
      error: e instanceof SyntaxError ? 'Invalid JSON' : e.message,
    });
  }
});
const pending = db.prepare(
  "SELECT state FROM dag_runs WHERE json_extract(state,'$.status') IN ('queued','retry_wait') AND json_extract(state,'$.due')<=? ORDER BY created,id LIMIT 32",
);
let ticking = false,
  leader = false,
  lastSchedule = 0,
  lastCleanup = 0;
async function tick() {
  if (ticking || stopping) return;
  ticking = true;
  let queuedWork = false;
  try {
    leader = await tx(async () => {
      if (!(await lead())) return false;
      const now = await clock();
      if (now - lastCleanup > 60000) {
        await db.prepare('DELETE FROM worker_presence WHERE seen<?').run(now - 300000);
        lastCleanup = now;
      }
      if (now - lastSchedule >= 500) {
        await jobs.reap(now);
        if ((await active.get()).n < capacity) await scheduler({ get, put, versions, saveDag }, now);
        const r = (await list()).find((x) => ['queued', 'retry_wait'].includes(x.status) && x.due <= now);
        if (r) await save(advance(r));
        lastSchedule = now;
      }
      for (const row of await pending.all(now)) {
        let r = JSON.parse(row.state);
        for (let i = 0; i < 32; i++) {
          const next = stepDag(r, now);
          if (next === r) break;
          r = prepareMailReview(next,now);
          if (r.status !== 'queued') break;
        }
        await saveDag(r);
        if (r.status === 'waiting_worker') queuedWork = true;
      }
      return true;
    });
    // One hint per child per committed batch, never from an open transaction.
    if (queuedWork && localWorkerIdentities && !stopping) notifyWorkers(workers);
  } catch {
    leader = false;
    console.error('Coordinator tick failed');
  } finally {
    ticking = false;
  }
}
// A committed local admission or completion need not wait a full polling
// interval. Coalesce the wave, retain the periodic fallback and tick guard.
let earlyTick;
function requestTick() {
  if (stopping || !localWorkerIdentities || earlyTick) return;
  earlyTick = setTimeout(() => {
    earlyTick = undefined;
    tick();
  }, 20);
}
const timer = setInterval(tick, 150);

const pool = workerServer({ jobs, token: workerToken, body, json, tx, clock, identities:localWorkerIdentities, onComplete:requestTick });
const remote = process.env.RELAY_TLS_PORT
  ? workerServer({ jobs, token: workerToken, body, json, tx, clock, secure: true })
  : null;
if (remote && !process.env.RELAY_WORKER_TOKEN)
  throw Error('Provision RELAY_WORKER_TOKEN for remote execution');
const listeners = [server, pool];
if (remote) {
  listeners.push(remote);
  remote.listen(Number(process.env.RELAY_TLS_PORT), process.env.RELAY_TLS_HOST || '127.0.0.1');
}
let mailTick;
const mailTimer=setInterval(()=>{
 if(!leader||stopping||mailTick||(!mailModule&&process.env.RELAY_MAIL_POLL!=='enabled'&&!process.env.RELAY_MAIL_ACCOUNT))return;
 mailTick=mailOperations().then(m=>m.tick()).catch(()=>console.error('Private mail maintenance paused')).finally(()=>{mailTick=null});
},60000);
let readingMail;
const intakeTimer=setInterval(()=>{
 if(!leader||stopping||readingMail)return;
 readingMail=(async()=>{
  const row=await db.prepare("SELECT state FROM dag_runs WHERE json_extract(state,'$.status')='waiting_mail' ORDER BY created LIMIT 1").get();
  if(!row)return;
  const original=JSON.parse(row.state);let result;
  try{result=await (await mailOperations()).intakeNode();if(result===null)return;}catch{result=undefined;}
  await tx(async()=>{if(!(await owns()))return;const latest=await findDag(original.id);if(JSON.stringify(latest)!==row.state)return;await saveDag(completeMailIntake(latest,result,await clock()));});
 })().catch(()=>console.error('Gmail intake node paused')).finally(()=>{readingMail=null;});
},1000);
let sending;
const deliveryTimer = setInterval(() => {
  if (!leader || sending || stopping) return;
  sending = Promise.resolve(clock())
    .then(dispatch)
    .catch(() => console.error('Outbox unavailable'))
    .finally(() => {
      sending = null;
    });
}, 750);
pool.listen(Number(process.env.RELAY_POOL_PORT ?? (process.env.PORT === '0' ? 0 : 4174)), '127.0.0.1', () => {
  server.listen(Number(process.env.PORT || 4173), publicOrigin ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('RelayForge Studio: http://127.0.0.1:' + server.address().port);
    tick();
    for (let i = 0; i < count; i++) launch();
  });
});
async function shutdown() {
  if (stopping) return;
  stopping = true;
  pendingAuth?.close?.();
  clearInterval(timer);
  clearTimeout(earlyTick);
  clearInterval(mailTimer);
  clearInterval(intakeTimer);
  clearInterval(deliveryTimer);
  for (const child of workers) child.kill();
  const until = Date.now() + 100000;
  while ((workers.size || ticking || sending || mailTick || readingMail) && Date.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 100));
  await Promise.all(listeners.map((s) => new Promise((resolve) => s.close(resolve))));
  await db.close();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
