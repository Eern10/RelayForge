import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {database} from '../src/database.mjs';
import {install,audit,permitted} from '../src/governance.mjs';
import {auditSnapshot,signAudit,verifyAudit} from '../src/audit-integrity.mjs';
test('signed audit snapshot binds workspace, ordering, actor and event count; detects edits/removals and wrong key',async t=>{
  const store=await database({RELAY_DB:':memory:'});t.after(()=>store.db.close());
  const workspace=await install(store,{RELAY_WORKSPACE:'audit-test'});
  await audit(store.db,'viewer','test.action','synthetic');
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const other=generateKeyPairSync('ed25519');
  const envelope=signAudit(await auditSnapshot(store.db),privateKey,1000);
  assert.equal(envelope.count,2);
  assert.equal(verifyAudit(envelope,publicKey,workspace),true);
  for(const change of [
    x=>{x.events[0][2]='different-actor'},
    x=>{x.events.pop();x.count--},
    x=>{x.events.reverse()},
    x=>{x.workspace='other-space'},
    x=>{x.createdAt++},
    x=>{x.signature='altered'}
  ]){const copy=structuredClone(envelope);change(copy);assert.equal(verifyAudit(copy,publicKey,workspace),false)}
  assert.equal(verifyAudit(envelope,other.publicKey,workspace),false);
  assert.equal(verifyAudit(envelope,publicKey,'other-space'),false);
});
test('viewer and editor reads are allowlisted, new unknown routes and methods fail closed',()=>{
  for(const role of ['viewer','editor']){
    for(const path of ['/api/dag','/api/dag/versions/1','/api/dag/diff/2','/api/session','/api/operations'])
      assert.equal(permitted(role,'GET',path),true);
    for(const path of ['/api/admin','/api/connections','/api/ledger','/api/future-private-route','/api/dag/versions/invalid'])
      assert.equal(permitted(role,'GET',path),false);
    assert.equal(permitted(role,'PUT','/api/infer'),false);
    assert.equal(permitted(role,'POST','/api/dag/publish'),false);
  }
  assert.equal(permitted('editor','POST','/api/dag/graph'),true);
  assert.equal(permitted('viewer','POST','/api/dag/graph'),false);
});
