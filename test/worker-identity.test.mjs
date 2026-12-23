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
