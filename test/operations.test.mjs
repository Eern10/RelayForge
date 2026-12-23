import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {database} from '../src/database.mjs';
import {install} from '../src/governance.mjs';
import {cancel,readiness,retention} from '../src/operations.mjs';
import {dispatcher,decideWrite} from '../src/outbox.mjs';
import {createDagRun,stepDag,DEFAULT_DAG} from '../public/dag.mjs';
async function fixture(path=':memory:'){
 const store=await database({RELAY_DB:path});await install(store);
 const {db}=store;
 db.exec('CREATE TABLE IF NOT EXISTS dag_runs(id TEXT PRIMARY KEY,state TEXT,created INTEGER);CREATE TABLE IF NOT EXISTS leases(id TEXT PRIMARY KEY,token TEXT);CREATE TABLE IF NOT EXISTS deliveries(event TEXT PRIMARY KEY,run TEXT)');
 const saveDag=r=>db.prepare('REPLACE INTO dag_runs VALUES(?,?,?)').run(r.id,JSON.stringify(r),r.created);
 const findDag=id=>JSON.parse(db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id).state);
 return {...store,saveDag,findDag,store:{binding:async()=>'bound',access:async()=>'mock'}};
}
test('provider accepts, coordinator loses acknowledgement, SQLite reopens and never resends',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'rf-ack-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'test.sqlite');
 let f=await fixture(path);
 const graph={nodes:[{type:'trigger',id:'a',x:0,y:0},{type:'slack',target:'C1234567',text:'test',id:'b',x:90,y:0}],edges:[{id:'e',from:'a',to:'b',when:'always'}]};
 const r=decideWrite(stepDag(stepDag(createDagRun(graph,{priority:'urgent',timeout:false}))), 'approve','bound');
 f.saveDag(r);
 let accepted=0;
 const send=async()=>{accepted++;throw Error('lost acknowledgement')};
 const original=f.saveDag;
 await assert.rejects(dispatcher({...f,send,saveDag:s=>{if(s.status==='uncertain')throw Error('simulated crash');original(s)}})(),/crash/);
 f.db.close();f=await fixture(path);
 assert.equal(f.findDag(r.id).status,'dispatching');
 await assert.rejects(cancel(f,r.id,'owner',Date.now()));
 await dispatcher({...f,send})(Date.now()+61000);
 await dispatcher({...f,send})();
 assert.equal(f.findDag(r.id).status,'uncertain');
 assert.equal(f.db.prepare('SELECT status FROM rf_effects').get().status,'uncertain');
 assert.equal(accepted,1);f.db.close();
});
test('cancel fences jobs, retention excludes deduplicated records, readiness signals failures',async()=>{
 const f=await fixture();
 const r=createDagRun(DEFAULT_DAG,{priority:'urgent',timeout:false});
 r.created=1;r.job={node:'start'};r.status='waiting_worker';f.saveDag(r);
 f.db.prepare('INSERT INTO leases VALUES(?,?)').run(r.id,'mock');
 await cancel(f,r.id,'owner',10);
 assert.equal(f.db.prepare('SELECT count(*) n FROM leases').get().n,0);
 await assert.rejects(retention(f.db,0,Date.now(),true));
 const preview=await retention(f.db,7,Date.now());
 assert.equal(preview.eligible,1);
 await assert.rejects(retention(f.db,7,Date.now(),true),/Preview/);
 f.db.prepare('INSERT INTO deliveries VALUES(?,?)').run('id',r.id);
 await assert.rejects(retention(f.db,7,Date.now(),true,preview.batch),/Preview/);
 assert.equal((await retention(f.db,7,Date.now())).eligible,0);
 assert.equal(f.findDag(r.id).status,'cancelled');
 assert.equal(readiness({leader:true,storage:true,workers:0,waiting:true}).ready,false);
 assert.equal(readiness({leader:true,storage:true,workers:1,waiting:true}).ready,true);
 assert.equal(readiness({leader:true,storage:false,workers:1}).ready,false);f.db.close();
});

test('cleanup removes only the reviewed batch',async()=>{
 const f=await fixture();
 const r=createDagRun(DEFAULT_DAG,{priority:'urgent',timeout:false});
 r.created=1;r.status='succeeded';f.saveDag(r);
 const {batch}=await retention(f.db,7,Date.now());
 assert.equal((await retention(f.db,7,Date.now(),true,batch)).eligible,1);
 assert.equal((await retention(f.db,7,Date.now())).eligible,0);
 f.db.close();
});

test('100 isolated lost-acknowledgement recovery trials retain exactly one mock acceptance each',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'rf-recovery-matrix-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'matrix.sqlite');
 let f=await fixture(path);
 try{
  let accepted=0;
  const send=async()=>{accepted++;throw Error('fixture: acknowledgement lost')};
  const graph={nodes:[{type:'trigger',id:'a',x:0,y:0},{type:'slack',target:'C1234567',text:'mock recovery',id:'b',x:90,y:0}],edges:[{id:'e',from:'a',to:'b',when:'always'}]};
  for(let i=0;i<100;i++){
    const r=decideWrite(stepDag(stepDag(createDagRun(graph,{priority:'urgent',timeout:false}))), 'approve','bound');
    f.saveDag(r);const original=f.saveDag;
    await assert.rejects(dispatcher({...f,send,saveDag:s=>{if(s.status==='uncertain')throw Error('fixture: coordinator crash');original(s)}})(),/crash/);
    f.db.close();f=await fixture(path);
    assert.equal(f.findDag(r.id).status,'dispatching');
    await dispatcher({...f,send})(Date.now()+61000);
    await dispatcher({...f,send})();
    assert.equal(f.findDag(r.id).status,'uncertain');
    assert.equal(accepted,i+1);
  }
  assert.equal(f.db.prepare("SELECT count(*) n FROM rf_effects WHERE status='uncertain'").get().n,100);
  assert.equal(f.db.prepare('SELECT count(*) n FROM dag_runs').get().n,100);
  assert.equal(accepted,100);
 }finally{f.db.close()}
});
