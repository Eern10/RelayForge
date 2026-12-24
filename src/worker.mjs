import { idleWait } from './worker-wakeup.mjs';
import { remoteClient } from './transport.mjs';
import { modelCapabilities } from './models.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
import { perform } from './tasks.mjs';
const token = process.env.RELAY_WORKER_TOKEN;
const port = Number(process.env.RELAY_PORT || 4174);
if (!token || token.length < 32 || !Number.isInteger(port))
  throw Error('Configure RELAY_WORKER_TOKEN and a numeric local port');
const worker = process.env.RELAY_WORKER_ID || ('worker-' + crypto.randomUUID().slice(0, 8));
if(!/^[-a-zA-Z0-9_]{1,64}$/.test(worker))throw Error('Invalid worker identity');
const capabilities = process.env.RELAY_ISOLATED_TEST === '1' ? ['summary'] : ['github', 'npm', 'summary'];
capabilities.push(...modelCapabilities());
if (capabilities.includes('github') && (process.env.RELAY_GITHUB_TOKEN || process.platform === 'darwin')) capabilities.push('private');
if (process.send) process.on('disconnect', () => process.exit(0));
async function localRpc(path, data) {
  const res = await fetch('http://127.0.0.1:' + port + '/internal/' + path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Error('Request rejected');
  return res.json();
}
const clients = process.env.RELAY_COORDINATOR
  ? process.env.RELAY_COORDINATOR.split(',').map((url) => remoteClient(url.trim(), token))
  : [localRpc];
let current = 0;
async function rpc(path, data) {
  for (let i = 0; i < clients.length; i++) {
    try {
      return await clients[current](path, data);
    } catch (error) {
      current = (current + 1) % clients.length;
      if (i + 1 === clients.length) throw error;
    }
  }
}
let draining = false;
process.on('SIGTERM', () => {
  draining = true;
});
const waitForWork = process.send && !process.env.RELAY_COORDINATOR ? idleWait(process) : sleep;
let offline = false;
while (!draining) {
  try {
    const job = await rpc('claim', { worker, capabilities });
    offline = false;
    if (!job) {
      await waitForWork(300 + Math.random() * 200);
      continue;
    }
    const result = { id: job.id, lease: job.lease, worker };
    const heartbeat = setInterval(
      () => rpc('renew', { id: job.id, lease: job.lease, worker }).catch(() => {}),
      30000,
    );
    try {
      result.value = await perform(job.task);
    } catch (e) {
      result.error = e.message;
    } finally {
      clearInterval(heartbeat);
    }
    await rpc('complete', result);
  } catch {
    if (!offline) console.error('Worker could not reach coordinator or lease expired.');
    offline = true;
    await sleep(3000);
  }
}

if (process.connected) process.disconnect();
