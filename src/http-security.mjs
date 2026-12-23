// Layered ingress controls; the local socket address is authoritative.
// A trusted production proxy should also enforce its own distributed quotas.
export const MAX_BODY_BYTES=65536;
export const httpOptions=Object.freeze({
  headersTimeout:10000,requestTimeout:15000,keepAliveTimeout:5000,
  maxHeaderSize:16384
});
export class InputError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
export const responseHeaders=(https=false)=>Object.freeze({
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
  ...(https?{'Strict-Transport-Security':'max-age=31536000'}:{})
});
export function checkDeclaredSize(req){
  const size=req.headers['content-length'];
  if(size!==undefined && (!/^\d+$/.test(String(size))||Number(size)>MAX_BODY_BYTES))
    throw new InputError(413,'Payload too large');
}
export async function readJson(req){
  checkDeclaredSize(req);
  const type=req.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if(type!=='application/json')throw new InputError(415,'JSON required');
  const parts=[];let size=0;
  // Do not destroy the underlying HTTP socket before responding with 413.
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>MAX_BODY_BYTES)throw new InputError(413,'Payload too large');
    parts.push(chunk);
  }
  let value;
  try{value=JSON.parse(Buffer.concat(parts).toString()||'{}')}
  catch{throw new InputError(400,'Invalid JSON')}
  if(!value||typeof value!=='object'||Array.isArray(value))
    throw new InputError(400,'JSON object required');
  return value;
}
export function ingressLimiter({limit,windowMs=60000,maxPeers=1024,clock=Date.now}){
  if(!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(windowMs)||windowMs<1||
     !Number.isSafeInteger(maxPeers)||maxPeers<1)throw Error('Invalid ingress limits');
  const peers=new Map();
  return peer=>{
    const now=clock();
    let entry=peers.get(peer);
    if(entry&&entry.reset<=now){peers.delete(peer);entry=undefined;}
    if(!entry){
      if(peers.size>=maxPeers){
        for(const [key,value] of peers)if(value.reset<=now)peers.delete(key);
        if(peers.size>=maxPeers)return {allowed:false,retryAfter:Math.ceil(windowMs/1000)};
      }
      entry={count:0,reset:now+windowMs};peers.set(peer,entry);
    }
    const allowed=entry.count<limit;
    if(allowed)entry.count++;
    return {allowed,retryAfter:Math.max(1,Math.ceil((entry.reset-now)/1000))};
  };
}
