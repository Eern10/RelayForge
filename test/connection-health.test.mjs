import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {vault} from '../src/providers.mjs';
import {connectionStatus} from '../src/oauth.mjs';
test('inventory, expiry, stale references, provider errors, revocation and redaction',async t=>{
  const db=new DatabaseSync(':memory:'); t.after(()=>db.close());
  const env={RELAY_VAULT_KEY:'aa'.repeat(32),GOOGLE_CLIENT_ID:'a',GOOGLE_CLIENT_SECRET:'hidden'};
  let ok=false,calls=0;
  const store=await vault(db,env,async(url,options)=>{
    calls++;assert.equal(options.redirect,'error');assert.ok(!url.includes('private'));
    if(!ok)throw Error('private');return Response.json({ok,revoked:ok});
  });
  const info=async()=>Object.fromEntries((await connectionStatus(store,env)).map(s=>[s.provider,s]));
  assert.equal((await info()).gmail.status,'configured');
  const link=async(p,data)=> (await store.connect(p,{access:'private',...data})).slice(0,8);
  const old=await link('gmail',{expires:1});
  assert.equal((await info()).gmail.status,'expired');
  assert.match((await store.manage('gmail',old,'test')).message,/expired/);
  const ref=await link('gmail',{refresh:'private'});
  await assert.rejects(store.manage('gmail',old,'disconnect'),/changed/);
  await assert.rejects(store.manage('gmail',ref,'revoke'),/Local grant retained/);
  assert.equal((await info()).gmail.status,'authorized');
  assert.doesNotMatch(JSON.stringify(await info()),/private|hidden/);
  ok=true;await store.manage('gmail',ref,'revoke');assert.equal(await store.binding('gmail'),undefined);
  const slack=await link('slack',{});await store.manage('slack',slack,'test');await store.manage('slack',slack,'revoke');
  const mock=await link('sheets',{mock:true});assert.equal((await info()).sheets.status,'mock');
  await store.manage('sheets',mock,'disconnect');assert.equal(calls,4);
});
