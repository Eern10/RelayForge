import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { database, postgresSQL } from '../src/database.mjs';
import { perform } from '../src/tasks.mjs';
test('cluster configuration fails closed without shared storage', async () => {
  await assert.rejects(database({ RELAY_CLUSTER: '1' }), /requires/);
  await assert.rejects(
    database({ RELAY_PG_URL: 'postgres://localhost/db?sslmode=disable' }),
    /query options/,
  );
});
test('SQL binds JSON timestamps numerically and preserves the status string', () => {
  const query = postgresSQL(
    "SELECT json_extract(state,'$.status') FROM dag_runs WHERE json_extract(state,'$.job.available')<=? AND id=?",
  );
  assert.match(query, /job,available/);
  assert.match(query, /bigint\)<=\$1 AND id=\$2/);
  assert.doesNotMatch(query, /status.*?\}'\)::bigint FROM/);
});
test('local transactions rollback and release the next writer', async () => {
  const { db, tx } = await database({ RELAY_DB: ':memory:' });
  db.exec('CREATE TABLE log(value TEXT)');
  const failing = tx(async () => {
    db.exec("INSERT INTO log VALUES('first')");
    await Promise.resolve();
    throw Error('rollback');
  });
  const good = tx(() => db.exec("INSERT INTO log VALUES('second')"));
  await assert.rejects(failing, /rollback/);
  await good;
  assert.equal(db.prepare('SELECT group_concat(value) AS s FROM log').get().s, 'second');
  db.close();
});
test('worker summary counts unicode code points, lines and words', async () => {
  const task = { type: 'summary', evidence: JSON.stringify({ values: ['hello world', '🌏'] }) };
  assert.deepEqual(JSON.parse(await perform(task)), { lines: 2, words: 3, characters: 13 });
});

test('SQLite retries only the lock and keeps concurrent writers in order', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-lock-'));
  const env = { RELAY_DB: join(dir, 'isolated.sqlite') };
  const { db, tx, contention } = await database(env);
  const other = await database(env);
  t.after(() => {
    other.db.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  other.db.exec('BEGIN IMMEDIATE');
  const calls = [];
  const first = tx(() => calls.push('first'));
  const second = tx(() => calls.push('second'));
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.ok(contention.sqlite_busy_retries_total > 0);
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
  assert.deepEqual(calls, []);
  other.db.exec('ROLLBACK');
  await Promise.all([first, second]);
  assert.deepEqual(calls, ['first', 'second']);
  assert.equal(contention.sqlite_busy_timeouts_total, 0);
  let attempted = 0;
  await assert.rejects(tx(() => {
    attempted++;
    throw Object.assign(Error('busy inside transaction'), { code: 'ERR_SQLITE_ERROR', errcode: 5 });
  }), /inside transaction/);
  assert.equal(attempted, 1);
});
