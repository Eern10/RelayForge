import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const url = new URL(process.env.RELAY_CANARY_ORIGIN || 'http://missing');
if (
  !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) ||
  url.pathname !== '/' ||
  url.search ||
  url.hash ||
  url.username ||
  url.password
)
  throw Error('Set a single HTTPS RELAY_CANARY_ORIGIN');
const token = process.env.RELAY_CANARY_TOKEN;
const count = Number(process.env.RELAY_CANARY_COUNT || 10);
const interval = Number(process.env.RELAY_CANARY_INTERVAL_MS || 2000);
if (
  !token ||
  token.length < 32 ||
  !Number.isInteger(count) ||
  count < 1 ||
  count > 120 ||
  !Number.isInteger(interval) ||
  interval < 1000 ||
  interval > 60000
)
  throw Error('Set a dedicated canary token, 1–120 checks and a 1000–60000 ms minimum start interval.');
async function call(id, key) {
  const res = await fetch(new URL('/api/canary' + (id ? '/' + id : ''), url), {
    method: id ? 'GET' : 'POST',
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, ...(key ? { 'Idempotency-Key': key } : {}) },
  });
  if (!res.ok) throw Error('Canary stopped after HTTP ' + res.status);
  return res.json();
}
const times = [];
for (let i = 0; i < count; i++) {
  const start = performance.now();
  const { id } = await call(null, randomUUID());
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid canary receipt');
  let state;
  do {
    await sleep(500);
    state = await call(id);
    if (state.status === 'failed' || performance.now() - start > 30000)
      throw Error('Canary failed or timed out. Check run ' + id);
  } while (state.status !== 'succeeded');
  const elapsed = Math.round(performance.now() - start);
  times.push(elapsed);
  console.log(JSON.stringify({ id, elapsedMs: elapsed }));
  if (i + 1 < count) await sleep(Math.max(0, interval - elapsed));
}
times.sort((a, b) => a - b);
console.log(JSON.stringify({ completed: times.length, p95Ms: times[Math.ceil(times.length * 0.95) - 1] }));
