import Ajv from 'ajv';
import { parse, parseAllDocuments } from 'yaml';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { tool, local, ref, version, toolsPath } from './local-tools.mjs';
import assert from 'node:assert/strict';
const read = (p) => readFileSync(p, 'utf8');
const spec = parse(read('aws/eks.yaml'));
const validate = new Ajv({ strict: false, allErrors: true }).compile(
  JSON.parse(tool('eksctl', ['utils', 'schema'])),
);
assert.ok(validate(spec), JSON.stringify(validate.errors));
assert.equal(new Set(spec.managedNodeGroups.flatMap((g) => g.availabilityZones)).size, 3);
const region = spec.metadata.region;
const repo = JSON.parse(read('aws/ecr.json'));
assert.equal(repo.imageTagMutability, 'IMMUTABLE');
tool('aws', [
  'ecr',
  'create-repository',
  '--cli-input-json',
  'file://aws/ecr.json',
  '--region',
  region,
  '--generate-cli-skeleton',
  'output',
  '--no-sign-request',
]);
const image = JSON.parse(read('.local/image.json'));
assert.equal(image.version, version);
assert.equal(image.ref, ref);
assert.equal(image.digest, tool('crane', ['digest', ref]));
const preview =
  '000000000000.dkr.ecr.' + region + '.amazonaws.com/' + repo.repositoryName + '@' + image.digest;
const rendered = tool(process.execPath, ['scripts/deploy.mjs', 'render'], {
  env: { HOME: local, PATH: toolsPath, RELAY_PROFILE: 'eks', RELAY_IMAGE: preview },
});
const docs = parseAllDocuments(rendered).map((d) => d.toJS());
const pg = docs.find((d) => d.kind === 'Cluster');
assert.equal(pg.spec.instances, 3);
assert.equal(pg.spec.storage.storageClass, 'relayforge-gp3');
assert.equal(pg.spec.postgresql.synchronous.failoverQuorum, true);
const workloads = docs.filter((d) => d.kind === 'Deployment');
assert.equal(workloads.length, 2);
for (const d of workloads) assert.equal(d.spec.template.spec.containers[0].image, preview);
const output = resolve(local, 'aws-plan');
mkdirSync(output, { recursive: true });
writeFileSync(
  output + '/preview.yaml',
  '# Offline example only. Account 000000000000 is a placeholder.\n' + rendered + '\n',
);
const report = {
  version,
  scope: 'Offline validation only',
  localHostname: 'http://relayforge.localhost:4173',
  registry: ref,
  digest: image.digest,
  platform: image.platform,
  region,
  awsResourcesCreated: 0,
  proposedZones: spec.availabilityZones,
  postgresInstances: pg.spec.instances,
  deployments: workloads.map((d) => [d.metadata.name, d.spec.replicas]),
  tools: {
    aws: tool('aws', ['--version']),
    eksctl: tool('eksctl', ['version']),
    kubectl: JSON.parse(tool('kubectl', ['version', '--client', '-o', 'json'])).clientVersion.gitVersion,
  },
};
writeFileSync(output + '/report.json', JSON.stringify(report, null, 2));
console.log(report);
