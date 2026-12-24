import { createServer as httpServer } from 'node:http';
import { createServer as httpsServer, request } from 'node:https';
import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import {httpOptions,InputError,checkDeclaredSize} from './http-security.mjs';

function tls() {
  const { RELAY_CA, RELAY_CERT, RELAY_KEY } = process.env;
  if (!RELAY_CA || !RELAY_CERT || !RELAY_KEY)
    throw Error('Mutual TLS needs RELAY_CA, RELAY_CERT and RELAY_KEY paths');
  return {
    ca: readFileSync(RELAY_CA),
    cert: readFileSync(RELAY_CERT),
    key: readFileSync(RELAY_KEY),
    minVersion: 'TLSv1.3',
    rejectUnauthorized: true,
  };
}

export function workerServer({ jobs, token, body, json, tx, clock = Date.now, secure = false, identities = null, onComplete }) {
  const expected = Buffer.from('Bearer ' + token);
  async function handler(req, res) {
    try {
      const given = Buffer.from(req.headers.authorization || '');
      const matches=candidate=>given.length===candidate.length && timingSafeEqual(given,candidate);
      let boundWorker, boundCredential;
      if(identities){
        // Small, process-local registry; each automatically launched worker has its own
        // randomly generated token, not the shared remote-worker credential.
        for(const [credential,identity] of identities)
          if (matches(Buffer.from('Bearer ' + credential))) {
            boundWorker = identity;
            boundCredential = credential;
          }
      }
      if (req.headers.origin || (identities ? !boundWorker : !matches(expected)))
        return json(res, 403, { error: 'Worker authentication required' });
      if (
        req.method !== 'POST' ||
        !['/internal/claim', '/internal/complete', '/internal/renew'].includes(req.url)
      )
        return json(res, 404, { error: 'Unknown operation' });
      checkDeclaredSize(req);
      const data = await body(req);
      if(boundWorker && data.worker!==boundWorker)
        return json(res,403,{error:'Worker identity does not match credential'});
      const result = await tx(async () => {
        const now = await clock();
        // An exit may have revoked this credential while we read the body
        // or waited for the writer. Never grant a new lease after cleanup.
        if (boundWorker && identities.get(boundCredential) !== boundWorker)
          throw new InputError(403, 'Worker credential expired');
        return jobs[req.url.slice(10)](data, now);
      });
      if (boundWorker && req.url === '/internal/complete') onComplete?.();
      return json(res, 200, result);
    } catch(e) {
      if(e instanceof InputError){
        res.setHeader('Connection','close');req.resume();
        return json(res,e.status,{error:e.message});
      }
      return json(res, 400, { error: 'Invalid request or expired lease' });
    }
  }
  return secure ? httpsServer({ ...httpOptions, ...tls(), requestCert: true }, handler) : httpServer(httpOptions,handler);
}

export function remoteClient(endpoint, token) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/')
    throw Error('Use an HTTPS coordinator origin');
  const options = tls();
  return (path, data) =>
    new Promise((resolve, reject) => {
      const req = request(
        new URL('/internal/' + path, url),
        {
          ...options,
          method: 'POST',
          signal: AbortSignal.timeout(8000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        },
        (res) => {
          let result = '';
          res.on('error', reject);
          res.on('data', (chunk) => {
            result += chunk;
            if (result.length > 65536) res.destroy(Error('Response too large'));
          });
          res.on('end', () => {
            if (res.statusCode !== 200) return reject(Error('Rejected'));
            try {
              resolve(JSON.parse(result));
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      req.on('error', reject);
      req.end(JSON.stringify(data));
    });
}
