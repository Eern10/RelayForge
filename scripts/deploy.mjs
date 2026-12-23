// Deploy only to an explicitly named, pre-provisioned Kubernetes context.
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const { RELAY_CONTEXT: context, RELAY_NAMESPACE: namespace, RELAY_IMAGE: image } = process.env;
const mode = process.argv[2] || 'check';
if (
  !['check', 'apply', 'render'].includes(mode) ||
  !image ||
  !/^[-a-z0-9./_:]+@sha256:[a-f0-9]{64}$/.test(image)
)
  throw Error('Supply RELAY_IMAGE pinned by digest and choose render, check or apply.');
process.env.PATH = resolve('.tools/bin') + ':' + process.env.PATH;
const eks = process.env.RELAY_PROFILE === 'eks';
const rendered = execFileSync(process.env.KUSTOMIZE || 'kustomize', ['build', eks ? 'aws' : 'deploy'], {
  encoding: 'utf8',
}).replaceAll('registry.example.com/relayforge:1.3.0', image);
if (rendered.split(image).length !== 3) throw Error('Expected two pinned workload images');
if (mode === 'render') {
  process.stdout.write(rendered);
  process.exit(0);
}
if (!context || !namespace || !/^[-a-z0-9]+$/.test(namespace))
  throw Error('Choose RELAY_CONTEXT and RELAY_NAMESPACE');
function kube(args, input) {
  return execFileSync('kubectl', ['--context', context, '--namespace', namespace, ...args], {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 700000,
  });
}
const json = (args) => JSON.parse(kube([...args, '-o', 'json']));
const nodes = json(['get', 'nodes']).items.filter(
  (n) => !n.spec.unschedulable && n.status.conditions.some((c) => c.type === 'Ready' && c.status === 'True'),
);
if (nodes.length < 3) throw Error('CloudNativePG needs three ready schedulable nodes');
kube(['get', 'crd', 'clusters.postgresql.cnpg.io', '-o', 'name']);
for (const name of [
  'relayforge-server-tls',
  'relayforge-worker-tls',
  'relayforge-coordinator',
  'relayforge-worker',
]) {
  kube(['get', 'secret', name, '-o', 'name']);
}
const documents = rendered.split(/^---\s*$/m);
const postgres = documents.find((d) => /^kind: Cluster$/m.test(d));
if (!postgres) throw Error('Missing database resource');
const storage = documents.find((d) => /^kind: StorageClass$/m.test(d));
const app = documents.filter((d) => d !== postgres && d !== storage).join('\n---\n');
console.log(kube(['apply', '--dry-run=server', '-f', '-'], rendered));
if (mode === 'check') process.exit(0);
if (storage) console.log(kube(['apply', '-f', '-'], storage));
console.log(kube(['apply', '-f', '-'], postgres));
console.log(
  kube(['wait', '--for=condition=Ready', 'cluster.postgresql.cnpg.io/relayforge-db', '--timeout=10m']),
);
const db = json(['get', 'cluster.postgresql.cnpg.io', 'relayforge-db']);
if (db.status.readyInstances !== 3) throw Error('All three database instances must be ready');
console.log(kube(['apply', '-f', '-'], app));
for (const role of ['coordinator', 'worker']) {
  console.log(kube(['rollout', 'status', 'deployment/relayforge-' + role, '--timeout=5m']));
}
for (const [selector, required] of [
  ['cnpg.io/cluster=relayforge-db', 3],
  ['app=relayforge,role=coordinator', 2],
  ['app=relayforge,role=worker', 2],
]) {
  const pods = json(['get', 'pods', '-l', selector]).items.filter(
    (p) =>
      !p.metadata.deletionTimestamp &&
      p.status.conditions?.some((c) => c.type === 'Ready' && c.status === 'True'),
  );
  const hosts = new Set(pods.map((p) => p.spec.nodeName));
  console.log(selector, hosts.size, 'distinct nodes');
  if (hosts.size < required) throw Error('Insufficient node spread');
}
const inspect = `fetch('http://127.0.0.1:4173/api/health',{headers:{Authorization:'Basic '+Buffer.from('operator:'+process.env.RELAY_ADMIN_PASSWORD).toString('base64')}}).then(async r=>{if(!r.ok)process.exit(1);const {mode,workers,epoch,elected}=await r.json();console.log(JSON.stringify({mode,workers,epoch,elected}))})`;
for (let i = 0; i < 15; i++) {
  const h = JSON.parse(kube(['exec', 'deployment/relayforge-coordinator', '--', 'node', '-e', inspect]));
  if (h.mode === 'postgres' && h.elected && h.workers >= 4) {
    console.log('Cluster check passed', h);
    process.exit(0);
  }
  await sleep(2000);
}
throw Error('Leader election or worker registration incomplete');
