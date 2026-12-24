import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {workerServer} from '../src/transport.mjs';
import {readJson} from '../src/http-security.mjs';

test('worker transport rejects missing, forged and browser-origin identities before dispatch',async t=>{
  const token=randomBytes(32).toString('hex');
  let claims=0;
  const server=workerServer({
    token,body:readJson,json(res,status,value){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))},
    jobs:{claim:()=>{claims++;return {mock:true}}},tx:async f=>f()
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/internal/claim';
  const request=headers=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:'{}'});
  assert.equal((await request({})).status,403);
  assert.equal((await request({Authorization:'Bearer '+randomBytes(32).toString('hex')})).status,403);
  assert.equal((await request({Authorization:'Bearer '+token,Origin:'https://outside.invalid'})).status,403);
  assert.equal(claims,0);
  assert.equal((await request({Authorization:'Bearer '+token})).status,200);
  assert.equal(claims,1);
});

test('bound local credentials cannot impersonate another worker or use the shared fallback',async t=>{
  const shared=randomBytes(32).toString('hex'),one=randomBytes(32).toString('hex'),two=randomBytes(32).toString('hex');
  const identities=new Map([[one,'worker-one'],[two,'worker-two']]);
  const accepted=[];
  const server=workerServer({token:shared,identities,body:readJson,
    json(res,status,value){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))},
    jobs:{claim:data=>{accepted.push(data.worker);return {mock:true}}},tx:async f=>f()});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/internal/claim';
  const request=(credential,worker)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential},body:JSON.stringify({worker,capabilities:['summary']})});
  assert.equal((await request(one,'worker-two')).status,403);
  assert.equal((await request(two,'worker-one')).status,403);
  assert.equal((await request(shared,'worker-one')).status,403);
  assert.equal((await request(one,'worker-one')).status,200);
  assert.equal((await request(two,'worker-two')).status,200);
  identities.delete(one);
  assert.equal((await request(one,'worker-one')).status,403);
  assert.deepEqual(accepted,['worker-one','worker-two']);
});

test('an authenticated claim queued behind exit cleanup cannot acquire a lease', async t => {
  const credential = randomBytes(32).toString('hex');
  const identities = new Map([[credential, 'child']]);
  let claims = 0;
  const server = workerServer({
    token: randomBytes(32).toString('hex'), identities, body: readJson,
    json(res, status, value) { res.writeHead(status); res.end(JSON.stringify(value)); },
    jobs: { claim() { claims++; return null; } },
    tx: async fn => { identities.delete(credential); return fn(); },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/internal/claim', {
    method: 'POST', headers: {'Content-Type':'application/json', Authorization:'Bearer ' + credential},
    body: JSON.stringify({worker:'child', capabilities:['summary']}),
  });
  assert.equal(response.status, 403);
  assert.equal(identities.size, 0);
  assert.equal(claims, 0);
});

test('only committed, authenticated local completions notify the scheduler', async t => {
  const key = randomBytes(32).toString('hex');
  const identities = new Map([[key,'bound']]);
  let committed = false, fail = false, wakes = 0;
  const server = workerServer({
    token: randomBytes(32).toString('hex'), identities, body: readJson,
    json(res, status, value) { res.writeHead(status); res.end(JSON.stringify(value)); },
    jobs: {
      claim: () => null,
      renew: () => ({ok:true}),
      complete(data) {
        if (data.lease !== 'current') throw Error('Stale job lease');
        return {ok:true};
      },
    },
    tx: async fn => {
      committed = false;
      const result = await fn();
      if (fail) throw Error('COMMIT failed');
      committed = true;
      return result;
    },
    onComplete() { assert.equal(committed, true); wakes++; },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const post = async (route, lease='current', worker='bound') => {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/internal/' + route, {
      method: 'POST', headers: {'Content-Type':'application/json', Authorization:'Bearer ' + key},
      body: JSON.stringify({worker, lease}),
    });
    await r.json();
    return r.status;
  };
  assert.equal(await post('claim'), 200);
  assert.equal(await post('renew'), 200);
  assert.equal(await post('complete', 'current', 'wrong'), 403);
  assert.equal(await post('complete', 'stale'), 400);
  fail = true;
  assert.equal(await post('complete'), 400);
  assert.equal(wakes, 0);
  fail = false;
  assert.equal(await post('complete'), 200);
  assert.equal(wakes, 1);
});
