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
