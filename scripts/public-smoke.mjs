// Explicitly selected HTTPS public lab; no credentials, redirects, or provider writes.
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const rawOrigin = process.env.RELAY_PUBLIC_LAB_ORIGIN;
if (!rawOrigin) throw Error('Set RELAY_PUBLIC_LAB_ORIGIN to the verified HTTPS public lab origin.');
const parsedOrigin = new URL(rawOrigin);
if (parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== rawOrigin || parsedOrigin.username || parsedOrigin.password)
  throw Error('Use an exact HTTPS origin without a path, credentials, query or fragment.');
const origin = parsedOrigin.origin;
const timings = [];
for (let i = 0; i < 3; i++) {
  for (const file of ['index.html', 'lab.css', 'lab.js', 'dag.mjs']) {
    const expected = readFileSync(new URL('../community/web/' + file, import.meta.url));
    const start = performance.now();
    const response = await fetch(origin + '/' + (file === 'index.html' ? '' : file), {
      redirect: 'error', signal: AbortSignal.timeout(10000), credentials: 'omit'
    });
    assert.equal(response.status, 200, file);
    const body = Buffer.from(await response.arrayBuffer());
    // The host may append its challenge script just before the closing body tag.
    if (file === 'index.html') assert.ok(body.toString().startsWith(expected.toString().split('</body>')[0]), 'Unexpected lab markup');
    else assert.ok(expected.equals(body), file + ' differs from local release');
    timings.push(Math.round(performance.now() - start));
    await wait(500);
  }
}
timings.sort((a,b) => a-b);
console.log(JSON.stringify({ origin, checkedAt:new Date().toISOString(), verified:timings.length,
  medianMs:(timings[5]+timings[6])/2, maxMs:timings.at(-1) }));
async function check(endpoint,body,code=200){
  const res=await fetch(origin+'/api/'+endpoint,{method:body?'POST':'GET',redirect:'error',
    headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,code,endpoint);
  return res.json();
}
const health=await check('health');
assert.equal(health.version,'1.1.0');
assert.equal(health.database,true);
const sample={priority:'urgent',match:'urgent',timeout:true,top:'Escalate',bottom:'Queue'};
for(const approve of [true,false]){
  const {ticket,run}=await check('run',{...sample,priority:approve?'urgent':'standard'});
  assert.equal(run.status,'waiting_approval');
  assert.equal(run.steps.lookup.attempts,2);
  assert.equal(run.steps.approve.output.values[0],approve?'Escalate':'Queue');
  const result=await check('decision',{ticket,approve});
  assert.equal(result.run.status,approve?'succeeded':'failed');
  assert.equal(result.delivery,'none');
  assert.equal(result.run.id,run.id);
}
await check('run',{...sample,action:{type:'gmail'}},401);
console.log('Worker and database reachable. Both cloud routes verified. Anonymous write rejected.');
