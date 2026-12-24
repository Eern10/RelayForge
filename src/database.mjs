import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

export function isSqliteBusy(error) {
  // SQLite extended result codes retain the primary code in the low byte.
  return error.code === 'ERR_SQLITE_ERROR' && (error.errcode & 255) === 5;
}

// Translate only the fixed SQL used by RelayForge, never request data.
export function postgresSQL(sql) {
  let i = 0;
  return sql
    .replaceAll('?', () => '$' + ++i)
    .replaceAll('created INTEGER', 'created BIGINT')
    .replace('id INTEGER PRIMARY KEY', 'id SERIAL PRIMARY KEY')
    .replace(/json_extract\(state,'\$\.([\w.]+)'\)/g, (_, path) => {
      const field = "(state::jsonb #>> '{" + path.replaceAll('.', ',') + "}')";
      return path === 'status' ? field : '(' + field + '::bigint)';
    });
}
export async function database(env = process.env) {
  const instance = randomUUID();
  if (env.RELAY_PG_HOST) {
    if (
      env.RELAY_PG_URL ||
      !env.RELAY_PG_PASSWORD ||
      !env.RELAY_PG_USER ||
      !env.RELAY_PG_DATABASE ||
      !/^[a-zA-Z0-9.-]+$/.test(env.RELAY_PG_HOST)
    )
      throw Error('Invalid PostgreSQL service configuration');
    const endpoint = new URL('postgresql://' + env.RELAY_PG_HOST);
    endpoint.username = env.RELAY_PG_USER;
    endpoint.password = env.RELAY_PG_PASSWORD;
    endpoint.pathname = '/' + env.RELAY_PG_DATABASE;
    env = { ...env, RELAY_PG_URL: endpoint.href };
  }
  if (!env.RELAY_PG_URL) {
    if (env.RELAY_CLUSTER === '1') throw Error('Cluster mode requires RELAY_PG_URL');
    const db = new DatabaseSync(
      env.RELAY_DB || new URL('../data/relayforge.sqlite', import.meta.url).pathname,
    );
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rf_quarantine'").get()){
      db.close();throw Error('Restored database is quarantined. Verify offline before cutover.');
    }
    db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
    const contention = { sqlite_busy_retries_total: 0, sqlite_busy_timeouts_total: 0 };
    // A native busy wait would freeze HTTP, probes and worker RPCs together.
    // Only retry lock acquisition. Never replay a transaction body or COMMIT.
    function tryBegin() {
      try {
        db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
      } finally {
        // Restore the connection setting before yielding to other callers.
        db.exec('PRAGMA busy_timeout=5000');
      }
    }
    async function begin(deadline) {
      for (let delay = 5; ; delay = Math.min(delay * 2, 50)) {
        try {
          tryBegin();
          return;
        } catch (error) {
          if (!isSqliteBusy(error)) throw error;
          const remaining = deadline - performance.now();
          if (remaining <= 0) {
            contention.sqlite_busy_timeouts_total++;
            throw error;
          }
          contention.sqlite_busy_retries_total++;
          await sleep(Math.min(delay, remaining));
        }
      }
    }
    let tail = Promise.resolve();
    function tx(fn) {
      const deadline = performance.now() + 5000;
      const task = tail.then(async () => {
        await begin(deadline);
        try {
          const result = await fn();
          db.exec('COMMIT');
          return result;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      });
      tail = task.catch(() => {});
      return task;
    }
    return {
      db,
      tx,
      instance,
      mode: 'sqlite',
      contention,
      owns: async () => true,
      lead: async () => true,
      health: async () => ({ leader: true, epoch: 1 }),
      clock: Date.now,
    };
  }
  let url;
  try {
    url = new URL(env.RELAY_PG_URL);
  } catch {
    throw Error('Invalid PostgreSQL connection URL');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.search || !['postgres:', 'postgresql:'].includes(url.protocol))
    throw Error('Use a PostgreSQL URL without query options');
  const ssl = env.RELAY_PG_CA
    ? { ca: readFileSync(env.RELAY_PG_CA), rejectUnauthorized: true }
    : !local || env.NODE_ENV === 'production'
      ? { rejectUnauthorized: true }
      : false;
  const pool = new pg.Pool({
    connectionString: url.href,
    ssl,
    max: 12,
    maxLifetimeSeconds: 45,
    keepAlive: true,
    connectionTimeoutMillis: 4000,
    statement_timeout: 8000,
    idle_in_transaction_session_timeout: 10000,
    allowExitOnIdle: true,
    application_name: 'relayforge-' + instance,
  });
  pool.on('error', () => console.error('PostgreSQL connection lost'));
  const writable = async () => {
    const { rows } = await pool.query(
      "SELECT NOT pg_is_in_recovery() AND current_setting('transaction_read_only')='off' AS ok",
    );
    return rows[0].ok;
  };
  const scope = new AsyncLocalStorage();
  const query = (sql, values) => (scope.getStore() || pool).query(postgresSQL(sql), values);
  function prepare(sql) {
    const all = async (...args) => {
      const result = await query(sql, args);
      for (const field of result.fields)
        if (field.dataTypeID === 20) {
          for (const row of result.rows)
            if (row[field.name] !== null) row[field.name] = Number(row[field.name]);
        }
      return result.rows;
    };
    return {
      all,
      get: async (...args) => (await all(...args))[0],
      run: async (...args) => ({ changes: (await query(sql, args)).rowCount }),
    };
  }
  const db = {
    prepare,
    exec: async (sql) => {
      await query(sql);
    },
    close: () => pool.end(),
  };
  // Serialize short state transitions across replicas. No provider IO inside a transaction.
  async function tx(fn) {
    const c = await pool.connect();
    // pg-pool only owns error handling while the connection is idle.
    // A writer switch can close a checked-out client between statements.
    let broken = false;
    const disconnected = () => {
      broken = true;
    };
    c.on('error', disconnected);
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(17472107)');
      const result = await scope.run(c, fn);
      if (broken) throw Object.assign(Error('Writer disconnected'), { code: '08006' });
      await c.query('COMMIT');
      return result;
    } catch (e) {
      if (!broken) await c.query('ROLLBACK').catch(disconnected);
      throw e;
    } finally {
      c.removeListener('error', disconnected);
      c.release(broken);
    }
  }
  await tx(() =>
    db.exec(`CREATE TABLE IF NOT EXISTS relay_leader(
   id integer PRIMARY KEY, owner text NOT NULL, epoch bigint NOT NULL, expires timestamptz NOT NULL)`),
  );
  const clock = async () =>
    (await prepare('SELECT floor(extract(epoch from clock_timestamp())*1000)::bigint AS ms').get()).ms;
  async function lead() {
    if (!scope.getStore()) throw Error('Election must run in a transaction');
    const row = await prepare(`INSERT INTO relay_leader VALUES(1,?,1,clock_timestamp()+interval '3 seconds')
   ON CONFLICT(id) DO UPDATE SET owner=EXCLUDED.owner,
   epoch=relay_leader.epoch+CASE WHEN relay_leader.owner=EXCLUDED.owner AND relay_leader.expires>clock_timestamp() THEN 0 ELSE 1 END,
   expires=clock_timestamp()+interval '3 seconds'
   WHERE relay_leader.owner=EXCLUDED.owner OR relay_leader.expires<=clock_timestamp()
   RETURNING epoch`).get(instance);
    return !!row;
  }
  async function health() {
    return (
      (await prepare(
        'SELECT owner=? AND expires>clock_timestamp() AS leader,epoch,expires>clock_timestamp() AS elected FROM relay_leader',
      ).get(instance)) || { leader: false, epoch: 0, elected: false }
    );
  }
  const owns = async () => Boolean((await health()).leader);
  return { db, tx, instance, mode: 'postgres', writable, lead, health, clock, owns };
}
