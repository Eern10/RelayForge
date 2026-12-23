import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {loadAttachment} from './attachments.mjs';

export const providers = {
  gmail: { scope: 'https://www.googleapis.com/auth/gmail.send' },
  sheets: { scope: 'https://www.googleapis.com/auth/spreadsheets' },
  slack: { scope: 'chat:write' },
};
export const mailScopes = Object.freeze({gmail_read:{scope:'https://www.googleapis.com/auth/gmail.readonly'},gmail_labels:{scope:'https://www.googleapis.com/auth/gmail.modify'}});
export function config(type, env = process.env) {
  if (!Object.hasOwn(providers, type)&&!Object.hasOwn(mailScopes,type)) throw Error('Choose gmail, sheets or slack');
  const slack = type === 'slack',
    prefix = slack ? 'SLACK' : type==='gmail_read'?'GOOGLE_READ':type==='gmail_labels'?'GOOGLE_LABELS':'GOOGLE';
  if(Object.hasOwn(mailScopes,type)&&env[prefix+'_CLIENT_ID'] && (env[prefix+'_CLIENT_ID']===env.GOOGLE_CLIENT_ID||env.GOOGLE_READ_CLIENT_ID===env.GOOGLE_LABELS_CLIENT_ID)) throw Error('Use distinct Gmail clients');
  const desktop = slack && env.SLACK_OAUTH_MODE === 'desktop';
  if (slack && !['desktop','bot'].includes(env.SLACK_OAUTH_MODE || 'bot')) throw Error('Invalid Slack OAuth mode');
  const client_id = env[prefix + '_CLIENT_ID'],
    client_secret = desktop ? undefined : env[prefix + '_CLIENT_SECRET'];
  const localSlack = 'http://localhost:4175/oauth/callback';
  const redirect_uri = env[prefix + '_REDIRECT_URI'] || (desktop ? localSlack : 'http://127.0.0.1:4175/oauth/callback');
  if (desktop && redirect_uri !== localSlack) throw Error('Desktop Slack requires the exact localhost callback');
  if (desktop && !client_id) throw Error('Set SLACK_CLIENT_ID');
  if (!client_id || (!desktop && !client_secret))
    throw Error('Set ' + prefix + '_CLIENT_ID and ' + prefix + '_CLIENT_SECRET');
  const u = new URL(redirect_uri);
  if (
    u.pathname !== '/oauth/callback' ||
    u.search ||
    u.hash ||
    u.username ||
    u.password ||
    (!desktop && u.protocol !== 'https:' && (slack || redirect_uri !== 'http://127.0.0.1:4175/oauth/callback'))
  )
    throw Error('Use an HTTPS /oauth/callback URL or the default Google loopback URL');
  return {
    client_id,
    desktop,
    client_secret,
    redirect_uri,
    scope: (providers[type]??mailScopes[type]).scope,
    authorize: slack
      ? 'https://slack.com/oauth/v2/authorize'
      : 'https://accounts.google.com/o/oauth2/v2/auth',
    endpoint: slack ? 'https://slack.com/api/oauth.v2.access' : 'https://oauth2.googleapis.com/token',
  };
}
export async function exchange(cfg, grant, request = fetch) {
  const { endpoint, client_id, client_secret } = cfg;
  const res = await request(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ ...grant, client_id, ...(cfg.desktop ? {} : {client_secret}) }),
  });
  if (!res.ok) throw Error('OAuth exchange rejected');
  const response = await res.json();
  if (response.ok === false) throw Error('OAuth grant rejected');
  const data = cfg.desktop && grant.grant_type === 'authorization_code' ? response.authed_user : response;
  if (!data || (cfg.desktop && data.token_type && data.token_type !== 'user') || typeof data.access_token !== 'string' || !data.access_token.trim() ||
      (data.expires_in !== undefined && (!Number.isSafeInteger(Number(data.expires_in)) || Number(data.expires_in)<=0)))
    throw Error('OAuth grant rejected');
  if (grant.grant_type === 'authorization_code' && !data.scope) throw Error('Required scope missing');
  if (data.scope && (typeof data.scope !== 'string' || !data.scope.split(/[ ,]+/).includes(cfg.scope)))
    throw Error('Required scope missing');
  if(Object.values(mailScopes).some(v=>v.scope===cfg.scope)&&data.scope&&data.scope!==cfg.scope)throw Error('Unexpected mail permissions');
  return {
    access: data.access_token,
    refresh: data.refresh_token ?? grant.refresh_token,
    expires: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : null,
  };
}
export async function vault(db, env = process.env, request = fetch) {
  await db.exec('CREATE TABLE IF NOT EXISTS oauth(provider TEXT PRIMARY KEY,binding TEXT,secret TEXT)');
  const read = (p) => db.prepare('SELECT * FROM oauth WHERE provider=?').get(p);
  function key() {
    if (!/^[a-fA-F0-9]{64}$/.test(env.RELAY_VAULT_KEY || ''))
      throw Error('Set a 32-byte hexadecimal RELAY_VAULT_KEY');
    return Buffer.from(env.RELAY_VAULT_KEY, 'hex');
  }
  function seal(p, b, t) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(Buffer.from(p + ':' + b));
    return Buffer.concat([
      iv,
      cipher.update(JSON.stringify(t)),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64');
  }
  function open(row) {
    const {provider:p,binding:b}=row;
      const raw = Buffer.from(row.secret, 'base64'),
        cipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
      cipher.setAAD(Buffer.from(p + ':' + b));
      cipher.setAuthTag(raw.subarray(-16));
      return JSON.parse(Buffer.concat([cipher.update(raw.subarray(12, -16)), cipher.final()]));
  }
  async function inspect(p) {
    const row=await read(p);
    if(!row)return {};
    try {
      const t=open(row);
      return {expires:t.expires??null, refreshable:!!t.refresh,
        status:t.mock?'mock':!t.access?'unavailable':t.expires && t.expires<=Date.now()?'expired':'authorized'};
    } catch {return {status:'unavailable'}}
  }
  return {
    inspect,
    async pilotLabel(){
      const row=await read('gmail_read');
      if(!row)return null;
      return open(row).pilotLabel;
    },
    async manage(p,reference,action){
      if(!Object.hasOwn(providers,p)||!['test','disconnect','revoke'].includes(action))throw Error('Invalid connection operation');
      const row=await read(p);
      if(!row||row.binding.slice(0,8)!==reference)throw Error('Connection changed. Refresh first.');
      if(action!=='disconnect'){
        try{
          const t=open(row);
          if(t.mock || !t.access)throw Error();
          if(action==='test'){
            if(t.expires && t.expires<=Date.now())return {message:'Access token expired. Reconnect or refresh before use.'};
            if(p!=='slack')return {message:'Local grant decrypts and has not expired. Google reachability unverified.'};
            const res=await request('https://slack.com/api/auth.test',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+t.access}});
            if(!res.ok || (await res.json()).ok!==true)throw Error();
            return {message:'Slack validated this access token.'};
          }
          const slack=p==='slack';
          const res=await request(slack?'https://slack.com/api/auth.revoke':'https://oauth2.googleapis.com/revoke',{
            method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
            ...(slack?{headers:{Authorization:'Bearer '+t.access}}:{body:new URLSearchParams({token:t.refresh||t.access})})
          });
          if(!res.ok)throw Error();
          if(slack){const result=await res.json();if(!result.ok||!result.revoked)throw Error()}
        }catch{throw Error('Provider verification failed. Local grant retained. Check the provider before retrying.')}
      }
      const removed=await db.prepare('DELETE FROM oauth WHERE provider=? AND binding=?').run(p,row.binding);
      if(!removed.changes)throw Error('Connection changed. Refresh first.');
      return {message:action==='revoke'?'Provider confirmed revocation. Check any related grants.':'Local grant removed. Provider access may still exist.'};
    },
    check: key,
    binding: async (p) => (await read(p))?.binding,
    remove: (p) => db.prepare('DELETE FROM oauth WHERE provider=?').run(p),
    async connect(p, t) {
      const b = crypto.randomUUID();
      await db
        .prepare(
          'INSERT INTO oauth VALUES(?,?,?) ON CONFLICT(provider) DO UPDATE SET binding=excluded.binding,secret=excluded.secret',
        )
        .run(p, b, seal(p, b, t));
      return b;
    },
    async access(p, b) {
      const row = await read(p);
      if (!row || row.binding !== b) throw Error('Connection changed');
      const t = open(row);
      if (t.mock) throw Error('Mock grant cannot authorize a delivery');
      if (!t.expires || t.expires > Date.now() + 60000) return t.access;
      if (!t.refresh) throw Error('Reconnect account');
      const next = await exchange(
        config(p, env),
        { grant_type: 'refresh_token', refresh_token: t.refresh },
        request,
      );
      if(p==='gmail_read'&&t.pilotLabel)next.pilotLabel=t.pilotLabel;
      if (
        !(
          await db
            .prepare('UPDATE oauth SET secret=? WHERE provider=? AND binding=? AND secret=?')
            .run(seal(p, b, next), p, b, row.secret)
        ).changes
      )
        throw Error('Connection changed');
      return next.access;
    },
  };
}

export function payload(a,readAttachment=loadAttachment) {
  if (a.type === 'gmail') {
    const subject = '=?UTF-8?B?' + Buffer.from(a.subject).toString('base64') + '?=';
    const b64=value=>Buffer.from(value).toString('base64').match(/.{1,76}/g)?.join('\r\n')||'';
    const headers=['To: '+a.target,'Subject: '+subject,'MIME-Version: 1.0'];
    if(a.threadId){
      if(!/^[a-f0-9]+$/i.test(a.threadId)||!/^<[^<>\s]{1,100}@[^<>\s]{1,100}>$/.test(a.inReplyTo))throw Error('Invalid thread headers');
      headers.push('In-Reply-To: '+a.inReplyTo,'References: '+a.inReplyTo);
    }
    const plain=['Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: base64','',b64(a.text)];
    let message;
    if(a.attachment){
      const bytes=readAttachment(a.attachment), boundary='relayforge_'+randomBytes(20).toString('hex');
      message=[...headers,'Content-Type: multipart/mixed; boundary="'+boundary+'"','',
        '--'+boundary,...plain,'--'+boundary,
        'Content-Type: '+a.attachment.mediaType+'; name="'+a.attachment.name+'"',
        'Content-Disposition: attachment; filename="'+a.attachment.name+'"',
        'Content-Transfer-Encoding: base64','',b64(bytes),'--'+boundary+'--',''].join('\r\n');
    }else message=[...headers,...plain].join('\r\n');
    return [
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      { ...(a.threadId?{threadId:a.threadId}:{}),raw: Buffer.from(message).toString('base64url') },
    ];
  }
  if (a.type === 'slack')
    return [
      'https://slack.com/api/chat.postMessage',
      {
        channel: a.target,
        text: a.text,
        mrkdwn: false,
        unfurl_links: false,
        unfurl_media: false,
        parse: 'none',
      },
    ];
  if (a.type === 'sheets')
    return [
      'https://sheets.googleapis.com/v4/spreadsheets/' +
        a.target +
        '/values/' +
        encodeURIComponent(a.range) +
        ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
      { values: [a.cells] },
    ];
  throw Error('Unknown write');
}
export async function deliver(action, access, request = fetch) {
  let url,body;try{[url,body]=payload(action)}catch{return {status:'failed'}}
  const res = await request(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return { status: [400, 401, 403, 404, 429].includes(res.status) ? 'failed' : 'uncertain' };
  const data = await res.json();
  if (action.type === 'slack' && data.ok === false) return { status: 'failed' };
  const receipt =
    action.type === 'slack' ? data.ts : action.type === 'gmail' ? data.id : data.updates?.updatedRange;
  return typeof receipt === 'string' && receipt
    ? { status: 'succeeded', receipt: receipt.slice(0, 200) }
    : { status: 'uncertain' };
}
