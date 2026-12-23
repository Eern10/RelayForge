import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { registry, ref, toolsPath, tool, local } from './local-tools.mjs';
mkdirSync(local + '/registry', { recursive: true, mode: 0o700 });
const child = spawn('crane', ['registry', 'serve', '--address', registry, '--disk', local + '/registry'], {
  env: { PATH: toolsPath, HOME: local },
  stdio: 'inherit',
});
child.on('error', () => {
  console.error('Install crane with npm run aws:tools');
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 0;
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => child.kill(sig));
await wait(700);
if (child.pid && child.exitCode === null && existsSync(local + '/relayforge.tar')) {
  try {
    tool('crane', ['push', local + '/relayforge.tar', ref]);
    console.log('Restored ' + ref);
  } catch {
    console.error('Local image restore failed. Rebuild with npm run image.');
  }
}
