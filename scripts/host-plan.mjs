// Offline preview only. Never connect to a Kubernetes API or provision storage.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseAllDocuments } from 'yaml';
import assert from 'node:assert/strict';
import { version } from './local-tools.mjs';

const image = JSON.parse(readFileSync('.local/image.json'));
assert.equal(image.version, version, 'Run npm run image to refresh the release');
assert.equal(image.platform, 'linux/amd64');
assert.match(image.digest, /^sha256:[0-9a-f]{64}$/);
const ref = 'registry.invalid/relayforge@' + image.digest;
const rendered = execFileSync(process.execPath, ['scripts/deploy.mjs','render'], {
  env: {...process.env, RELAY_PROFILE:'self-hosted', RELAY_IMAGE:ref}, encoding:'utf8'
});
const docs = parseAllDocuments(rendered).map(doc => doc.toJS());
const db = docs.find(d=>d.kind==='Cluster');
assert.equal(db.spec.instances,3);
assert.equal(db.spec.affinity.podAntiAffinityType,'required');
assert.equal(db.spec.affinity.topologyKey,'kubernetes.io/hostname');
assert.equal(db.spec.postgresql.synchronous.dataDurability,'required');
db.spec.storage.storageClass='relayforge-local';
const service = docs.find(d=>d.kind==='Service');
assert.equal(service.spec.type??'ClusterIP','ClusterIP');
for (const [name,count] of [['coordinator',2],['worker',4]]) {
  const deployment=docs.find(d=>d.kind==='Deployment' && d.metadata.name==='relayforge-'+name);
  assert.equal(deployment.spec.replicas,count);
  const pod=deployment.spec.template.spec;
  assert.equal(pod.containers[0].image,ref);
  assert.ok(pod.topologySpreadConstraints.some(c=>c.topologyKey==='kubernetes.io/hostname' &&
    c.minDomains>=2 && c.whenUnsatisfiable==='DoNotSchedule'));
  pod.nodeSelector={...pod.nodeSelector,'kubernetes.io/arch':'amd64','kubernetes.io/os':'linux'};
}
assert.ok(docs.every(d=>['Deployment','Service','PodDisruptionBudget','Cluster'].includes(d.kind)));
const output='.local/hosts-preview.yaml';
writeFileSync(output, '# Offline preview. Replace registry.invalid before deployment.\n'+
  docs.map(d=>JSON.stringify(d,null,2)).join('\n---\n')+'\n');
console.log(output, image.digest, 'Only local files were used.');
