import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

export const version = JSON.parse(readFileSync('package.json')).version;
export const registry = '127.0.0.1:5509';
export const ref = registry + '/relayforge:' + version;
export const baseDigest = 'sha256:1e2a191da7ef812346099744c3eabe9206ad21fdde53e9c2f5d2eaa76aeb60e0';
export const toolsPath = resolve('.tools/bin') + ':' + process.env.PATH;
export const local = resolve('.local');
export function tool(name, args, options = {}) {
  mkdirSync(local, { recursive: true, mode: 0o700 });
  const env = {
    PATH: toolsPath,
    HOME: local,
    DOCKER_CONFIG: resolve('.local/docker'),
    AWS_EC2_METADATA_DISABLED: 'true',
    AWS_CONFIG_FILE: '/dev/null',
    AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
    AWS_PAGER: '',
    AWS_ENDPOINT_URL: 'http://127.0.0.1:1',
    COPYFILE_DISABLE: '1',
    LANG: 'en_US.UTF-8',
  };
  return execFileSync(name, args, {
    encoding: 'utf8',
    env,
    timeout: 300000,
    maxBuffer: 8 * 1024 * 1024,
    ...options,
  }).trim();
}
