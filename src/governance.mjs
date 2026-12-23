import {createHash,randomBytes,randomUUID} from 'node:crypto';

const roles=['viewer','editor','owner'];
const digest=s=>createHash('sha256').update(s).digest('hex');
export const username=s=>typeof s==='string' && /^[a-z][a-z0-9_-]{1,31}$/.test(s);
export function permitted(role,method,path){
  if(!roles.includes(role))return false;
  if(path.startsWith('/api/admin')||path.startsWith('/api/connections')||path.startsWith('/api/ledger'))return role==='owner';
  if(role==='owner')return true;
  // Least privilege: newly introduced API routes are not implicitly readable
  // by lower-privilege roles. Explicitly review every new route.
  if(method==='GET')return ['/api/session','/api/instance','/api/health','/api/monitor','/api/operations',
    '/api/dag','/api/state','/api/improvement','/api/benchmark','/api/distill'].includes(path)
    || /^\/api\/dag\/(?:versions|diff)\/\d+$/.test(path);
  if(method!=='POST')return false;
  if(['/api/mcp','/api/infer','/api/logout'].includes(path))return true;
  return role==='editor' && ['/api/graph','/api/run','/api/dag/graph','/api/dag/run'].includes(path);
}
export async function audit(db,actor,action,subject=''){
  await db.prepare('INSERT INTO rf_audit VALUES(?,?,?,?,?)').run(randomUUID(),Date.now(),actor,action,subject);
}
// One physical database per workspace. Additive, transactional schema with a stable local identifier.
export async function install({db,tx},env=process.env){
  return tx(async()=>{
    await db.exec('CREATE TABLE IF NOT EXISTS rf_space(slot INTEGER PRIMARY KEY,workspace TEXT NOT NULL,version INTEGER NOT NULL)');
    const space=await db.prepare('SELECT * FROM rf_space WHERE slot=1').get();
    if(space && space.version!==1)throw Error('Unsupported workspace schema');
    if(space && env.RELAY_WORKSPACE && space.workspace!==env.RELAY_WORKSPACE)throw Error('Workspace mismatch');
    const workspace=space?.workspace??env.RELAY_WORKSPACE??randomUUID();
    if(!/^[a-zA-Z0-9_-]{2,64}$/.test(workspace))throw Error('Invalid workspace identifier');
    await db.exec(`
      CREATE TABLE IF NOT EXISTS rf_members(name TEXT PRIMARY KEY,role TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS rf_sessions(hash TEXT PRIMARY KEY,challenge TEXT UNIQUE,member TEXT,expires BIGINT NOT NULL);
      CREATE TABLE IF NOT EXISTS rf_audit(event TEXT PRIMARY KEY,at BIGINT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,subject TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS rf_audit_at ON rf_audit(at);
      CREATE TABLE IF NOT EXISTS rf_effects(item TEXT PRIMARY KEY,run TEXT NOT NULL,node TEXT NOT NULL,status TEXT NOT NULL,updated BIGINT NOT NULL);
    `);
    if(!space){
      await db.prepare('INSERT INTO rf_space VALUES(1,?,1)').run(workspace);
      await db.prepare('INSERT INTO rf_members VALUES(?,?)').run('owner','owner');
      await audit(db,'system','workspace.initialized',workspace);
    }
    const owner=await db.prepare("SELECT role FROM rf_members WHERE name='owner'").get();
    if(owner?.role!=='owner')throw Error('Missing local workspace owner');
    return workspace;
  });
}
export function governance({db,tx},workspace){
  const cookie='rf_'+digest(workspace).slice(0,16);
  const lookup=req=>{
    const value=req.headers.cookie?.split(/; */).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1);
    return value && /^[0-9a-f]{64}$/.test(value)?digest(value):'';
  };
  const session=async req=>db.prepare('SELECT m.name,m.role FROM rf_members m JOIN rf_sessions s ON s.member=m.name WHERE s.hash=? AND s.expires>?').get(lookup(req),Date.now());
  return {
    session,
    async challenge(req,res){
      const secret=randomBytes(32).toString('hex'),id=randomBytes(8).toString('hex');
      await tx(async()=>{
        await db.prepare('DELETE FROM rf_sessions WHERE expires<=? OR hash=?').run(Date.now(),lookup(req));
        if((await db.prepare('SELECT count(*) AS n FROM rf_sessions WHERE member IS NULL').get()).n>=30)throw Error('Too many pending requests');
        await db.prepare('INSERT INTO rf_sessions VALUES(?,?,NULL,?)').run(digest(secret),id,Date.now()+300000);
      });
      res.setHeader('Set-Cookie',cookie+'='+secret+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800');
      return {id};
    },
    async approve(id,name){
      return tx(async()=>{
        const member=await db.prepare('SELECT role FROM rf_members WHERE name=?').get(name);
        if(!member || !roles.includes(member.role))throw Error('Unknown workspace member');
        const r=await db.prepare('UPDATE rf_sessions SET member=?,challenge=NULL,expires=? WHERE challenge=? AND expires>? AND member IS NULL').run(name,Date.now()+28800000,id,Date.now());
        if(r.changes!==1)throw Error('Unknown or expired browser request');
        await audit(db,'terminal','session.approved',name);
      });
    },
    async logout(req,res){
      await tx(()=>db.prepare('DELETE FROM rf_sessions WHERE hash=?').run(lookup(req)));
      res.setHeader('Set-Cookie',cookie+'=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    },
    async change(name,role,actor){
      if(!username(name)||name==='owner'||!['editor','viewer','disabled'].includes(role))throw Error('Choose an alias and a non-owner role');
      return tx(async()=>{
        await db.prepare('INSERT INTO rf_members VALUES(?,?) ON CONFLICT(name) DO UPDATE SET role=excluded.role').run(name,role);
        await db.prepare('DELETE FROM rf_sessions WHERE member=?').run(name);
        await audit(db,actor,'role.'+role,name);
      });
    },
    async list(){
      return {workspace,members:await db.prepare('SELECT name,role FROM rf_members ORDER BY name').all(),
        events:await db.prepare('SELECT at,actor,action,subject FROM rf_audit ORDER BY at DESC LIMIT 60').all()};
    }
  };
}
