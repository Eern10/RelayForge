import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from '../src/database.mjs';
import {install} from '../src/governance.mjs';
import {mailService} from '../src/mail-service.mjs';
test('private mail service: demo isolation, labelled correction, holdout and rollback',async t=>{
 const d=await database({RELAY_DB:':memory:'});t.after(()=>d.db.close());const workspace=await install(d,{});
 const {handle}=await mailService({...d,workspace,fixture:true});
 await assert.rejects(handle('summary',{},'gmail'));
 await handle('demo');const summary=await handle('summary');
 assert.equal(summary.items.length,7);assert.equal(summary.items.filter(x=>x.status==='quarantined').length,2);
 assert.equal(summary.report.eligible,false);
 await assert.rejects(handle('promote',{base:'mail-v1',confirm:true,token:summary.report.token}));
 const item=await handle('sample',{text:'Necesito factura'});
 await handle('feedback',{id:item.id,category:'billing'});
 const {report}=await handle('summary');assert.equal(report.eligible,true);
 await assert.rejects(handle('promote',{base:'mail-v1',token:report.token}));
 await handle('promote',{base:'mail-v1',token:report.token,confirm:true});
 assert.equal((await handle('sample',{text:'Falta factura'})).decision.category,'billing');
 assert.equal((await handle('detail',{id:item.id})).policy,'mail-v1');
 await handle('rollback',{base:'mail-v2',confirm:true});
 assert.equal((await handle('summary')).active,'mail-v1')
})
