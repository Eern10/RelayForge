import { database } from './database.mjs';
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { config, exchange, vault, providers } from './providers.mjs';
import { mkdirSync } from 'node:fs';
process.umask(0o077);
const [provider, action] = process.argv.slice(2);
if (!Object.hasOwn(providers, provider)) throw Error('Choose gmail, slack or sheets');
mkdirSync('data', { recursive: true });
const { db, tx } = await database();
const store = await vault(db);
if (action === 'disconnect') {
  await store.remove(provider);
  console.log('Local grant removed. Revoke access at the provider too.');
  process.exit(0);
}
store.check();
const cfg = config(provider),
  state = randomBytes(32).toString('hex'),
  verifier = randomBytes(48).toString('base64url');
const { client_id, redirect_uri, scope } = cfg;
const google = provider !== 'slack';
const params = new URLSearchParams({ client_id, redirect_uri, scope, state, response_type: 'code' });
if (google) {
  params.set('prompt', 'consent');
  params.set('access_type', 'offline');
  params.set('code_challenge_method', 'S256');
  params.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'));
}
let used = false;
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const url = new URL(req.url, 'http://localhost');
  if (
    used ||
    req.method !== 'GET' ||
    url.pathname !== '/oauth/callback' ||
    url.searchParams.get('state') !== state
  ) {
    res.writeHead(400);
    return res.end('Invalid or expired authorization.');
  }
  used = true;
  clearTimeout(timer);
  try {
    const code = url.searchParams.get('code');
    if (!code) throw Error();
    const grant = await exchange(cfg, {
      code,
      redirect_uri,
      grant_type: 'authorization_code',
      ...(google ? { code_verifier: verifier } : {}),
    });
    const binding = await store.connect(provider, grant);
    console.log(provider + ' connected · ' + binding.slice(0, 8));
    res.end('Connected. Close this tab and return to RelayForge.');
  } catch {
    process.exitCode = 1;
    res.writeHead(400);
    res.end('Authorization failed. Restart the connection from Terminal.');
  } finally {
    server.close();
  }
});
const timer = setTimeout(() => {
  server.close();
  console.error('Authorization expired');
  process.exitCode = 1;
}, 300000);
server.listen(4175, '127.0.0.1', () =>
  console.log(
    'Open this private authorization link in your browser within five minutes:\n' +
      cfg.authorize +
      '?' +
      params,
  ),
);
