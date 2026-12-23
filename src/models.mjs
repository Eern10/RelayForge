// No provider receives credentials, write tools or authority to approve.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

export const binary = fileURLToPath(new URL('../data/relay-agent', import.meta.url));
export function modelCapabilities(env = process.env) {
  const caps = [];
  if (process.platform === 'darwin' && existsSync(binary)) caps.push('agent');
  if (env.RELAY_TEST_PROVIDER === '1') caps.push('agent-test');
  return caps;
}

function apple({ task, evidence, agent, reserve }) {
  if (!modelCapabilities().includes('agent')) throw Error('Model unavailable');
  const role = agent ? '[' + agent + (reserve ? ' / standby: independently verify' : ' / primary') + '] ' : '';
  return new Promise((resolve, reject) => {
    const child = execFile(binary, [], {
      timeout: 90000, killSignal: 'SIGKILL', maxBuffer: 65536, env: { PATH: '/usr/bin:/bin' }
    }, (err, out) => err || !out.trim() ? reject(Error('Model unavailable')) : resolve(out.trim().slice(0,3000)));
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify({ task: role + task, evidence }));
  });
}

function deterministicTest(input) {
  if (process.env.RELAY_TEST_PROVIDER !== '1') throw Error('Model unavailable');
  if (process.env.RELAY_TEST_PRIMARY_FAILURE === '1' && !input.reserve) throw Error('Model unavailable');
  const { priority, values, memory = [] } = JSON.parse(input.evidence);
  return '[DETERMINISTIC TEST] ' + input.agent + ' · ' + priority + ' · inputs=' + values.length + ' · memory=' + memory.length;
}

export async function inferModel(input) {
  if (input.provider === 'deterministic-test') return deterministicTest(input);
  if ((input.provider ?? 'apple') === 'apple') return apple(input);
  throw Error('Model unavailable');
}
