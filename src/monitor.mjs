import { createDagRun } from '../public/dag.mjs';

export function canary(now) {
  const graph = {
    nodes: ['trigger', 'transform', 'summary', 'merge'].map((type, i) => ({
      id: 'check' + i,
      type,
      x: i * 180,
      y: 100,
      label: 'Service check',
    })),
    edges: [0, 1, 2].map((i) => ({
      id: 'edge' + i,
      from: 'check' + i,
      to: 'check' + (i + 1),
      when: 'always',
    })),
  };
  return { ...createDagRun(graph, { priority: 'standard', timeout: false }), created: now, source: 'canary' };
}

export function monitor({ db, mode, instance, clock, health, jobs, capacity }) {
  const recent = db.prepare(`SELECT CAST(created / 60000 AS INTEGER) AS minute,
 json_extract(state,'$.status') AS status,count(*) AS n FROM dag_runs
 WHERE created>=? GROUP BY 1,2 ORDER BY 1`);
  const live = db.prepare(`SELECT json_extract(state,'$.status') AS status,count(*) AS n,
 min(created) AS oldest FROM dag_runs WHERE json_extract(state,'$.status') NOT IN ('failed','succeeded','cancelled') GROUP BY 1`);
  const pgStatus =
    mode === 'postgres'
      ? db.prepare(`SELECT pg_is_in_recovery() AS replica,
 current_setting('transaction_read_only') AS readonly,pg_postmaster_start_time() AS started,
 CASE WHEN EXISTS(SELECT 1 FROM pg_stat_replication WHERE state IS NULL) THEN NULL
 ELSE (SELECT count(*) FROM pg_stat_replication WHERE state='streaming') END AS streaming`)
      : null;
  let pending,
    last,
    until = 0;
  async function collect() {
    const started = performance.now(),
      now = await clock(),
      minute = Math.floor(now / 60000);
    const database = pgStatus ? await pgStatus.get() : await db.prepare("SELECT CASE WHEN query_only THEN 'on' ELSE 'off' END AS readonly FROM pragma_query_only").get();
    const latencyMs = Number((performance.now() - started).toFixed(1));
    const buckets = Array.from({ length: 30 }, (_, i) => ({
      minute: minute + i - 29,
      total: 0,
      failed: 0,
      succeeded: 0,
    }));
    for (const row of await recent.all((minute - 29) * 60000)) {
      const b = buckets[row.minute - minute + 29];
      if (!b) continue;
      b.total += row.n;
      if (row.status === 'failed' || row.status === 'succeeded') b[row.status] += row.n;
    }
    const counts = await live.all(),
      workers = await jobs.online(now),
      election = await health();
    const legacyActive=Number((await db.prepare("SELECT count(*) AS n FROM runs WHERE json_extract(state,'$.status') NOT IN ('failed','succeeded','cancelled')").get()).n);
    const active = counts.reduce((n, c) => n + Number(c.n), 0)+legacyActive;
    const alerts = [];
    if (database.replica || database.readonly !== 'off') alerts.push('Database is read-only');
    if (election.elected === false) alerts.push('No elected coordinator');
    if (!workers.length) alerts.push('No workers reporting');
    if (active >= capacity * 0.8) alerts.push('Active runs at 80% of capacity or higher');
    if (counts.some((c) => c.status === 'uncertain')) alerts.push('A delivery requires reconciliation');
    if (buckets.slice(-5).some((b) => b.failed)) alerts.push('Failed runs started in the past five minutes');
    return {
      mode,
      instance,
      ...election,
      now,
      capacity,
      active,
      legacyActive,
      counts,
      workers,
      database,
      latencyMs,
      buckets,
      alerts,
    };
  }
  return async () => {
    if (Date.now() < until) return last;
    if (!pending)
      pending = collect()
        .then((result) => {
          last = result;
          until = Date.now() + 1500;
          return result;
        })
        .finally(() => {
          pending = null;
        });
    return pending;
  };
}
export function prometheus(m, counters = {}) {
  const values = {
    leader: Number(m.leader),
    epoch: m.epoch,
    workers: m.workers.length,
    active_runs: m.active,
    capacity: m.capacity,
    database_probe_seconds: m.latencyMs / 1000,
    database_writable: Number(!m.database.replica && m.database.readonly === 'off'),
    runs_30m: m.buckets.reduce((s, x) => s + x.total, 0),
    failed_5m: m.buckets.slice(-5).reduce((s, x) => s + x.failed, 0),
    uncertain: m.counts.find((x) => x.status === 'uncertain')?.n || 0,
  };
  if (m.mode === 'postgres' && m.database.streaming != null) values.streaming_replicas = m.database.streaming;
  return Object.entries({ ...values, ...counters })
    .map(([key, value]) => {
      const type = Object.hasOwn(counters, key) ? 'counter' : 'gauge';
      return '# TYPE relayforge_' + key + ' ' + type + '\nrelayforge_' + key + ' ' + value + '\n';
    })
    .join('');
}
