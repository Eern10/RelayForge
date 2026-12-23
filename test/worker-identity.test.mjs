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
