import { mkdirSync, mkdtempSync, cpSync, rmSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { registry, ref, baseDigest, version, tool, local } from './local-tools.mjs';
import assert from 'node:assert/strict';

const base = registry + '/base/node:24';
mkdirSync(local, { recursive: true, mode: 0o700 });
const folder = mkdtempSync(local + '/stage-');
const app = folder + '/app';
try {
  if (!(await fetch('http://' + registry + '/v2/', { redirect: 'error' })).ok)
    throw Error('Start npm run registry first');
  let digest;
  try {
    digest = tool('crane', ['digest', base], { stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {}
  if (digest !== baseDigest)
    tool('crane', [
      'copy',
      '--platform',
      'linux/amd64',
      'public.ecr.aws/docker/library/node@' + baseDigest,
      base,
    ]);
  assert.equal(tool('crane', ['digest', base]), baseDigest);
  mkdirSync(app + '/data', { recursive: true });
  for (const item of ['package.json', 'package-lock.json']) cpSync(item, app + '/' + item);
  tool(
    'npm',
    ['ci', '--os=linux', '--cpu=x64', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: app },
  );
  for (const item of ['public', 'src'])
    cpSync(item, app + '/' + item, { recursive: true, filter: (p) => !p.split('/').at(-1).startsWith('.') });
  const archive = folder + '/app.tar';
  tool('tar', ['--format', 'ustar', '--uid', '1000', '--gid', '1000', '-cf', archive, '-C', folder, 'app']);
  const listing = tool('tar', ['tf', archive]);
  if (/(^|\/)\.env|\.sqlite|\.pem$|\.key$|\.node$|\.DS_Store/m.test(listing))
    throw Error('Unexpected file in application layer');
  tool('crane', [
    'mutate',
    base,
    '--append',
    archive,
    '--workdir',
    '/app',
    '--user',
    '1000:1000',
    '--env',
    'NODE_ENV=production',
    '--env',
    'RELAY_CLUSTER=1',
    '--cmd',
    'node,src/server.mjs',
    '--label',
    'org.opencontainers.image.version=' + version,
    '--tag',
    ref,
  ]);
  tool('crane', ['validate', '--remote', ref]);
  const config = JSON.parse(tool('crane', ['config', ref]));
  assert.equal(config.architecture, 'amd64');
  assert.equal(config.os, 'linux');
  assert.deepEqual(config.config.Cmd, ['node', 'src/server.mjs']);
  assert.equal(config.config.User, '1000:1000');
  tool('crane', ['pull', ref, folder + '/relayforge.tar']);
  tool('crane', ['validate', '--tarball', folder + '/relayforge.tar']);
  renameSync(folder + '/relayforge.tar', resolve(local, 'relayforge.tar'));
  // Publish the archive representation so a restore yields the same digest.
  tool('crane', ['push', local + '/relayforge.tar', ref]);
  tool('crane', ['validate', '--remote', ref]);
  const image = { ref, digest: tool('crane', ['digest', ref]), baseDigest, platform: 'linux/amd64', version };
  writeFileSync(local + '/image.json', JSON.stringify(image, null, 2));
  console.log(JSON.stringify(image, null, 2));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
