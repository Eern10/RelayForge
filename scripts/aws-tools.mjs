// Workspace-only Apple Silicon installer. No login, cloud actions or shell profile edits.
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  existsSync,
  mkdtempSync,
  chmodSync,
  renameSync,
  symlinkSync,
  rmSync,
  readFileSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';

if (process.platform !== 'darwin' || process.arch !== 'arm64')
  throw Error('Use an Apple Silicon Mac or install these tools on PATH manually.');
const bin = resolve('.tools/bin');
mkdirSync(bin, { recursive: true });
const tmp = mkdtempSync(resolve('.tools/install-'));
const github = 'https://github.com/';
const sources = [
  [
    'kubectl',
    'https://dl.k8s.io/release/v1.38.0/bin/darwin/arm64/kubectl',
    '6a684d35df8804a63611144380b918cbcc0874a316f0c41917fbb1c167b2b978',
  ],
  [
    'aws',
    'https://awscli.amazonaws.com/AWSCLIV2-2.44.7.pkg',
    'ae11cc569ab44602838b9161251a5893343c19e8963883b25ea1f72e568f710e',
  ],
  [
    'eksctl',
    github + 'eksctl-io/eksctl/releases/download/v0.234.0/eksctl_Darwin_arm64.tar.gz',
    '1b12a15cf87cff962c8089beac18a4878d805656885dc77d4f0c554bae946ad8',
  ],
  [
    'crane',
    github + 'google/go-containerregistry/releases/download/v0.22.1/go-containerregistry_Darwin_arm64.tar.gz',
    '2231fc8df8806d20d680ff1225db44e095a55dd6ac1ae8eced4faf4b278b78fb',
  ],
  [
    'kustomize',
    github +
      'kubernetes-sigs/kustomize/releases/download/kustomize/v5.8.3/kustomize_v5.8.3_darwin_arm64.tar.gz',
    '4cbb08e209d8fff47cd60bfb6407daaf5ee699f9b9295849a1065024fac2d1ef',
  ],
  [
    'kubeconform',
    github + 'yannh/kubeconform/releases/download/v0.8.0/kubeconform-darwin-arm64.tar.gz',
    'f84f4dfbebf4a6b0b230385fa065a39ea35e02608c2b50d025dcf64775a69d67',
  ],
];
try {
  for (const [name, url, checksum] of sources) {
    const dest = join(bin, name);
    if (existsSync(dest)) {
      console.log(name, 'already installed');
      continue;
    }
    const file = join(tmp, name + '.download');
    execFileSync('curl', [
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--retry',
      '2',
      url,
      '-o',
      file,
    ]);
    if (createHash('sha256').update(readFileSync(file)).digest('hex') !== checksum)
      throw Error('Unexpected download for ' + name);
    if (name === 'aws') {
      const sig = execFileSync('pkgutil', ['--check-signature', file], { encoding: 'utf8' });
      if (!sig.includes('94KV3E626L')) throw Error('Unknown AWS CLI signer');
      execFileSync('pkgutil', ['--expand-full', file, join(tmp, 'expanded')]);
      renameSync(join(tmp, 'expanded/aws-cli.pkg/Payload/aws-cli'), resolve('.tools/aws-cli'));
      symlinkSync('../aws-cli/aws', dest);
    } else if (name === 'kubectl') {
      renameSync(file, dest);
      chmodSync(dest, 0o755);
    } else execFileSync('tar', ['xzf', file, '-C', bin, name]);
    console.log('Installed', name);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
