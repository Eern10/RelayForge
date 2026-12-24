import { agentEvidence } from './evidence.mjs';
import { createDagRun, agentRoute, AGENT_ROUTES } from '../public/dag.mjs';

export async function configureSchedule(input, versions, now = Date.now()) {
  if (input.enabled === false) return null;
  const { minutes, priority, base } = input;
  if (
    input.enabled !== true ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 10080 ||
    !['standard', 'urgent'].includes(priority)
  )
    throw Error('Choose 1–10080 whole minutes and a valid priority.');
  await versions.check(base);
  return { version: base, minutes, priority, next: now + minutes * 60000 };
}

// Tick, claim and complete are called inside BEGIN IMMEDIATE transactions.
export async function scheduler({ get, put, versions, saveDag }, now = Date.now()) {
  const schedule = await get('schedule', null);
  if (!schedule || schedule.next > now) return;
  const { version, priority, minutes } = schedule;
  const run = createDagRun((await versions.read(version)).graph, { priority, timeout: false });
  await saveDag({ ...run, source: 'schedule', version, created: now });
  const interval = minutes * 60000;
  schedule.next += interval * (1 + Math.floor((now - schedule.next) / interval));
  await put('schedule', schedule);
}

function log(run, kind, message, now) {
  const { node, type, attempt } = run.job;
  run.events.push({ node, type, attempt, kind, message, at: now, ...(run.job.agent ? { agent: run.job.agent, worker: run.job.worker, provider: run.job.provider } : {}) });
}
function fail(run, now, reason) {
  log(run, 'failed', reason, now);
  run.steps[run.job.node].status = run.status = 'failed';
  delete run.job;
}

export async function queue({ db, saveDag, findDag }) {
  await db.exec(`CREATE INDEX IF NOT EXISTS ready_jobs ON dag_runs(json_extract(state,'$.job.available'))
  WHERE json_extract(state,'$.status')='waiting_worker'`);
  const pending = db.prepare(`SELECT state FROM dag_runs WHERE json_extract(state,'$.status')='waiting_worker'
 AND json_extract(state,'$.job.available')<=? AND (created,id)>(?,?) ORDER BY created,id LIMIT 12`);
  async function* candidates(now) {
    let created = -1,
      id = '';
    while (true) {
      const rows = await pending.all(now, created, id);
      for (const row of rows) {
        const run = JSON.parse(row.state);
        created = run.created;
        id = run.id;
        yield run;
      }
      if (rows.length < 12) return;
    }
  }
  await db.exec(
    'CREATE TABLE IF NOT EXISTS worker_presence(worker TEXT PRIMARY KEY,capabilities TEXT NOT NULL,seen BIGINT NOT NULL)',
  );
  const presence = db.prepare(
    'INSERT INTO worker_presence VALUES(?,?,?) ON CONFLICT(worker) DO UPDATE SET seen=excluded.seen,capabilities=excluded.capabilities',
  );
  const touched = new Map();
  // A named reserve is a separate claim on a compatible worker, not a relabelled retry.
  // Never retry external write nodes here; those remain exclusively in the outbox.
  function agentExpired(j, now) {
    if (j.type !== 'agent') return false;
    if (!j.attempt) return j.initialDeadline !== undefined && now >= j.initialDeadline;
    if (j.attempt >= 2) return now >= j.available;
    return now >= (j.reserveDeadline ?? j.available + 45000);
  }
  // Supervisor-only, inside the SQLite writer transaction. A completed,
  // cancelled or backed-off attempt has no lease and must stay untouched.
  async function localExit(worker, now) {
    await db.prepare('DELETE FROM worker_presence WHERE worker=?').run(worker);
    touched.delete(worker);
    const rows = await db.prepare(`SELECT d.state, l.token FROM dag_runs d
      JOIN leases l ON l.id=d.id
      WHERE json_extract(d.state,'$.status')='waiting_worker'
        AND json_extract(d.state,'$.job.worker')=?`).all(worker);
    for (const row of rows) {
      const r = JSON.parse(row.state);
      const j = r.job;
      const n = r.graph.nodes.find(node => node.id === j.node);
      if (j.available <= now || n?.type !== j.type || r.steps[j.node]?.status !== 'waiting_worker') continue;
      // Only computations guaranteed to die with the process qualify.
      // A native model subprocess or a provider request may still be running.
      const testAgent = j.type === 'agent' && n.provider === 'deterministic-test';
      if (j.type !== 'summary' && !testAgent) continue;
      const revoked = await db.prepare('DELETE FROM leases WHERE id=? AND token=?').run(r.id, row.token);
      if (!revoked.changes) continue;
      log(r, 'worker_exit', 'Local worker exited. Lease revoked for ' + worker, now);
      if (j.attempt >= (testAgent ? 2 : (n.maxAttempts ?? 3))) {
        fail(r, now, 'Local worker exited on the final attempt');
      } else {
        j.available = now;
        if (testAgent) j.reserveDeadline = now + 45000;
      }
      await saveDag(r);
    }
  }
  async function reap(now) {
    for await (const r of candidates(now)) {
      const job = r.job;
      if (job.type !== 'agent') {
        const limit = r.graph.nodes.find(n=>n.id===job.node).maxAttempts ?? 3;
        if (job.attempt < limit && now < (job.available + 120000)) continue;
        await db.prepare('DELETE FROM leases WHERE id=?').run(r.id);
        fail(r, now, 'Read worker unavailable or retry budget exhausted');
        await saveDag(r);
        continue;
      }
      if (!agentExpired(job, now)) continue;
      await db.prepare('DELETE FROM leases WHERE id=?').run(r.id);
      fail(r, now, 'Agent capacity or reserve lease expired; no unverified result accepted');
      await saveDag(r);
    }
  }
  async function claim({ worker, capabilities }, now = Date.now()) {
    if (typeof worker !== 'string' || !/^[-a-zA-Z0-9_]{1,64}$/.test(worker) || !Array.isArray(capabilities))
      throw Error('Invalid worker');
    if (!touched.has(worker) || now - touched.get(worker) > 10000) {
      await presence.run(
        worker,
        JSON.stringify(
          ['github', 'npm', 'agent', 'agent-test', 'private', 'summary'].filter((x) => capabilities.includes(x)),
        ),
        now,
      );
      touched.set(worker, now);
      for (const [name, seen] of touched) if (now - seen > 130000) touched.delete(name);
    }
    for await (const r of candidates(now)) {
      const j = r.job;
      const n = r.graph.nodes.find((n) => n.id === j.node);
      if (agentExpired(j, now) || j.attempt >= (n.maxAttempts ?? 3) && j.type !== 'agent') {
        await db.prepare('DELETE FROM leases WHERE id=?').run(r.id);
        fail(r, now, 'Worker capacity or attempt limit reached');
        await saveDag(r);
        continue;
      }
      const capability = j.type === 'agent' && n.provider === 'deterministic-test' ? 'agent-test' : j.type;
      if (
        !capabilities.includes(capability) ||
        (n.type === 'github' && n.auth && !capabilities.includes('private'))
      )
        continue;
      if (j.type === 'summary' && Buffer.byteLength(JSON.stringify(r.steps[n.id].output)) > 24000) {
        fail(r, now, 'Text statistics input exceeds 24 KB');
        await saveDag(r);
        continue;
      }
      if (j.type === 'agent') {
        j.provider = n.provider ?? 'apple';
        j.primary ||= agentRoute(n);
        j.reserve ||= AGENT_ROUTES[j.primary];
        if (j.attempt) {
          // Reserve cannot reuse the primary worker identity; expired lease stays fenced.
          if (worker === (j.primaryWorker || j.worker)) continue;
          if (j.attempt >= 2) continue;
          j.primaryWorker ||= j.worker;
          j.agent = j.reserve;
        } else {
          j.primaryWorker = worker;
          j.agent = j.primary;
        }
      }
      j.attempt++;
      j.available = now + 120000;
      if (j.type !== 'agent') j.hardDeadline = now + 240000;
      j.worker = worker;
      if (j.type === 'agent' && j.attempt === 2) log(r, 'failover', j.primary + ' → ' + j.reserve + ' · reserve worker ' + worker, now);
      // Lease secrets live outside the run state exposed to the editor.
      const lease = crypto.randomUUID();
      await db
        .prepare('INSERT INTO leases VALUES(?,?) ON CONFLICT(id) DO UPDATE SET token=excluded.token')
        .run(r.id, lease);
      log(r, 'claimed', 'Claimed by ' + worker, now);
      await saveDag(r);
      const task =
        j.type === 'summary'
          ? { type: 'summary', evidence: JSON.stringify({ values: r.steps[n.id].output.values }) }
          : j.type === 'agent'
            ? { type: j.type, task: n.task, agent: j.agent, reserve: j.attempt > 1, provider: j.provider, evidence: agentEvidence(r,n) }
            : { type: j.type, target: n.target, auth: n.auth === true };
      return { id: r.id, lease, task, worker };
    }
    return null;
  }
  async function renew({ id, lease, worker }, now = Date.now()) {
    const r = await findDag(id);
    if (
      !r?.job ||
      r.job.worker !== worker ||
      r.job.available <= now ||
      typeof lease !== 'string' ||
      (await db.prepare('SELECT token FROM leases WHERE id=?').get(id))?.token !== lease
    )
      throw Error('Stale job lease');
    // A heartbeat reports liveness, but cannot extend an AI attempt beyond its deadline.
    if (r.job.type !== 'agent') r.job.available = Math.min(now + 120000, r.job.hardDeadline ?? now + 120000);
    await saveDag(r);
    await db.prepare('UPDATE worker_presence SET seen=? WHERE worker=?').run(now, worker);
    return { ok: true };
  }
  async function complete({ id, lease, worker, value, error }, now = Date.now()) {
    const r = await findDag(id),
      j = r?.job;
    if (
      !j ||
      worker !== j.worker ||
      j.available <= now ||
      typeof lease !== 'string' ||
      (await db.prepare('SELECT token FROM leases WHERE id=?').get(id))?.token !== lease
    )
      throw Error('Stale job lease');
    await db.prepare('DELETE FROM leases WHERE id=?').run(id);
    const step = r.steps[j.node];
    if (error) {
      const reason = [
        'GitHub rate limit reached',
        'Request failed',
        'Credential unavailable',
        'Model unavailable',
        'Response invalid',
        'Transient error',
      ].includes(error)
        ? error
        : 'Worker error';
      if (j.type === 'agent' && j.attempt === 1) {
        j.available = now;
        j.reserveDeadline = now + 45000;
        log(r, 'retry', reason + ' · waiting for a different compatible reserve worker', now);
      } else if (j.type !== 'agent' && reason === 'Transient error' && j.attempt < (r.graph.nodes.find(n => n.id === j.node).maxAttempts ?? 3)) {
        j.available = now + 2000 * j.attempt;
        log(r, 'retry', 'Retry scheduled', now);
      } else fail(r, now, reason);
    } else {
      if (typeof value !== 'string' || !value.trim() || value.length > 3000)
        throw Error('Invalid worker output');
      step.output.values.push(value);
      step.status = 'succeeded';
      r.status = 'queued';
      r.due = 0;
      if (j.type === 'agent') step.agent = { provider: j.provider, primary: j.primary, completedBy: j.agent, worker: j.worker, failover: j.attempt > 1 };
      log(r, 'succeeded', (j.agent ? j.agent + ' via ' : '') + j.worker + ' completed ' + j.type, now);
      delete r.job;
    }
    await saveDag(r);
    return { ok: true };
  }
  await db.exec('CREATE TABLE IF NOT EXISTS leases(id TEXT PRIMARY KEY, token TEXT NOT NULL)');
  return {
    claim,
    localExit,
    complete,
    reap,
    renew,
    async online(now = Date.now()) {
      const rows = await db
        .prepare('SELECT worker,capabilities FROM worker_presence WHERE seen>? ORDER BY worker')
        .all(now - 45000);
      return rows.map((r) => ({ worker: r.worker, capabilities: JSON.parse(r.capabilities) }));
    },
  };
}
