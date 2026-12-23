// Bring up a private disposable database for the existing coordinator failure test.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
process.umask(0o077);
const bind = createServer().listen(0, '127.0.0.1');
await once(bind, 'listening');
const port = bind.address().port;
bind.close();
const root = mkdtempSync(join(tmpdir(), 'relay-load-'));
const dir = join(root, 'db');
const env = { HOME: root, PATH: process.env.PATH, LC_ALL: 'C' };
const bin = process.env.PG_BIN || (existsSync('.tools/postgres/bin/postgres') ? '.tools/postgres/bin' : '');
const pg = (name, args) => execFileSync(bin ? resolve(bin, name) : name, args, { env, stdio: 'pipe' });
const password = randomBytes(32).toString('hex');
const file = join(root, 'password');
writeFileSync(file, password + '\n');
let started = false;
try {
  pg('initdb', [
    '-D',
    dir,
    '-A',
    'scram-sha-256',
    '--pwfile=' + file,
    '-U',
    'relay',
    '-E',
    'UTF8',
    '--locale=C',
  ]);
  pg('pg_ctl', [
    '-D',
    dir,
    '-o',
    '-p ' + port + " -h 127.0.0.1 -c unix_socket_directories='' -c shared_buffers=16MB",
    '-l',
    join(root, 'pg.log'),
    '-w',
    'start',
  ]);
  started = true;
  execFileSync(process.execPath, ['scripts/load.mjs'], {
    stdio: 'inherit',
    env: {
      ...env,
      RUNS: process.env.RUNS || '200',
      CONCURRENCY: process.env.CONCURRENCY || '12',
      RELAY_TEST_PG_URL: 'postgresql://relay:' + password + '@127.0.0.1:' + port + '/postgres',
    },
  });
} finally {
  if (started) pg('pg_ctl', ['-D', dir, '-m', 'fast', '-w', 'stop']);
  rmSync(root, { recursive: true, force: true });
}
