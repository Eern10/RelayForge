import { timingSafeEqual } from 'node:crypto';

export function accessPolicy(env) {
  const { RELAY_ADMIN_PASSWORD: admin, RELAY_WEBHOOK_TOKEN: hook } = env;
  const hardened = env.NODE_ENV === 'production';
  if (hardened && (!admin || !hook || !env.RELAY_WORKER_TOKEN))
    throw Error('Production requires separate admin, webhook and worker credentials');
  const keys = [admin, hook, env.RELAY_WORKER_TOKEN, env.RELAY_CANARY_TOKEN, env.RELAY_METRICS_TOKEN].filter(
    Boolean,
  );
  if (keys.some((k) => k.length < 32) || new Set(keys).size !== keys.length)
    throw Error('Use distinct credentials of at least 32 characters');
  const matches = (given, expected) => {
    const a = Buffer.from(given || ''),
      b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  return (path, given) => {
    if (path.startsWith('/api/canary'))
      return !!env.RELAY_CANARY_TOKEN && matches(given, 'Bearer ' + env.RELAY_CANARY_TOKEN);
    if (path === '/metrics')
      return !!env.RELAY_METRICS_TOKEN && matches(given, 'Bearer ' + env.RELAY_METRICS_TOKEN);
    if (path === '/hooks/admissions') return !hook || matches(given, 'Bearer ' + hook);
    return !admin || matches(given, 'Basic ' + Buffer.from('operator:' + admin).toString('base64'));
  };
}
