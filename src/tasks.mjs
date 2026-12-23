import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateTask, AGENT_ROUTES } from '../public/dag.mjs';
export const binary = fileURLToPath(new URL('../data/relay-agent', import.meta.url));
function command(path, args, input, timeout) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      path,
      args,
      { timeout, maxBuffer: 65536, env: { PATH: '/usr/bin:/bin' } },
      (err, out) => (err ? reject(Error('Unavailable')) : resolve(out.trim())),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
async function token() {
  if (process.env.RELAY_GITHUB_TOKEN) return process.env.RELAY_GITHUB_TOKEN;
  return command(
    '/usr/bin/security',
    ['find-generic-password', '-s', 'RelayForge.GitHub', '-a', 'relayforge', '-w'],
    '',
    15000,
  );
}
export async function perform(task, request = fetch, credential = token) {
  validateTask(task);
  if (task.type === 'summary') {
    const { values } = JSON.parse(task.evidence);
    const text = values.join('\n');
    return JSON.stringify({
      words: text.match(/\S+/gu)?.length || 0,
      lines: text ? text.split('\n').length : 0,
      characters: [...text].length,
    });
  }
  if (task.type === 'agent') {
    const identities = [...Object.keys(AGENT_ROUTES), ...Object.values(AGENT_ROUTES)];
    if (task.agent !== undefined && !identities.includes(task.agent)) throw Error('Response invalid');
    try {
      const role = task.agent ? '[' + task.agent + (task.reserve ? ' / standby: independently verify the same evidence before answering' : ' / primary') + '] ' : '';
      const answer = await command(
        binary,
        [],
        JSON.stringify({ task: role + task.task, evidence: task.evidence }),
        90000,
      );
      if (answer) return answer.slice(0, 3000);
    } catch {}
    throw Error('Model unavailable');
  }
  if (!['github', 'npm'].includes(task.type)) throw Error('Request failed');
  const github = task.type === 'github';
  const url = github
    ? 'https://api.github.com/repos/' + task.target
    : 'https://registry.npmjs.org/' + encodeURIComponent(task.target) + '/latest';
  const headers = {};
  if (github && task.auth) {
    let key;
    try {
      key = await credential();
    } catch {}
    if (!key) throw Error('Credential unavailable');
    headers.Authorization = 'Bearer ' + key;
  }
  try {
    const response = await request(url, { headers, redirect: 'error', signal: AbortSignal.timeout(12000) });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 403 && response.headers?.get('x-ratelimit-remaining') === '0')
        throw Error('GitHub rate limit reached');
      throw Error(response.status === 429 || response.status >= 500 ? 'Transient error' : 'Request failed');
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 2000000) throw Error('Response invalid');
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString());
    if (
      github &&
      [data.stargazers_count, data.forks_count, data.open_issues_count].every(Number.isSafeInteger)
    )
      return JSON.stringify({
        repository: task.target,
        stars: data.stargazers_count,
        forks: data.forks_count,
        openIssuesAndPRs: data.open_issues_count,
      });
    if (!github && typeof data.version === 'string' && /^[0-9a-zA-Z.+-]{1,128}$/.test(data.version))
      return JSON.stringify({ package: task.target, version: data.version });
    throw Error('Response invalid');
  } catch (e) {
    throw Error(
      ['GitHub rate limit reached', 'Response invalid', 'Request failed'].includes(e.message)
        ? e.message
        : 'Transient error',
    );
  }
}
