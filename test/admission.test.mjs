import test from 'node:test';
import assert from 'node:assert/strict';
import { database } from '../src/database.mjs';
import { admissionWriter } from '../src/admission.mjs';

async function fixture(t) {
  const {db, tx, mode} = await database({RELAY_DB: ':memory:'});
  t.after(() => db.close());
  db.exec('CREATE TABLE events(key TEXT PRIMARY KEY)');
  let commits = 0;
  const writer = admissionWriter({db, mode, tx: async fn => {
    const result = await tx(fn);
    commits++;
    return result;
  }});
  const keys = () => db.prepare('SELECT key FROM events ORDER BY rowid').all().map(row => row.key);
  const insert = key => db.prepare('INSERT INTO events VALUES(?)').run(key);
  return {writer, keys, insert, commits: () => commits};
}

test('SQLite admissions share a commit and preserve serial deduplication, quotas and rollback', async t => {
  const f = await fixture(t);
  const submit = key => f.writer(async () => {
    if (f.keys().includes(key)) return 'duplicate';
    if (f.keys().length >= 2) throw Error('Run capacity reached');
    f.insert(key);
    if (key === 'bad') throw Error('invalid');
    return 'admitted';
  }).then(value => {
    assert.equal(f.commits(), 1);
    return value;
  });
  const results = await Promise.allSettled(['one','bad','two','three','one'].map(submit));
  assert.deepEqual(results.map(r => r.value ?? r.reason.message),
    ['admitted','invalid','admitted','Run capacity reached','duplicate']);
  assert.deepEqual(f.keys(), ['one','two']);
  assert.equal(f.commits(), 1);
});

test('a storage failure aborts every pending response and the next batch can run', async t => {
  const f = await fixture(t);
  const results = await Promise.allSettled([
    f.writer(() => f.insert('one')),
    f.writer(() => f.insert('one')),
    f.writer(() => f.insert('two')),
  ]);
  assert.ok(results.every(r => r.status === 'rejected' && r.reason.code === 'ERR_SQLITE_ERROR'));
  assert.deepEqual(f.keys(), []);
  assert.equal(f.commits(), 0);
  await f.writer(() => f.insert('one'));
  assert.deepEqual(f.keys(), ['one']);
});

test('batches stop at eight and leave PostgreSQL transaction handling unchanged', async t => {
  const f = await fixture(t);
  await Promise.all(Array.from({length:17}, (_, i) => f.writer(() => f.insert(String(i)))));
  assert.equal(f.commits(), 3);
  assert.deepEqual(f.keys(), Array.from({length:17}, (_, i) => String(i)));
  const tx = () => {};
  assert.equal(admissionWriter({mode:'postgres',tx}), tx);
});

test('a deferred COMMIT failure cannot acknowledge an admission or its replay', async t => {
  const store = await database({RELAY_DB: ':memory:'});
  const {db} = store;
  t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE parent(id INTEGER PRIMARY KEY);
    CREATE TABLE events(id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED);`);
  const submit = admissionWriter(store);
  const seen = [];
  const responses = await Promise.allSettled([
    submit(() => { db.exec('INSERT INTO events VALUES(1)'); return 'created'; }),
    submit(() => {
      seen.push(db.prepare('SELECT count(*) n FROM events').get().n);
      return 'duplicate';
    }),
  ]);
  assert.deepEqual(seen, [1]);
  assert.ok(responses.every(r => r.status === 'rejected' && /FOREIGN KEY/.test(r.reason.message)));
  assert.equal(db.prepare('SELECT count(*) n FROM events').get().n, 0);
});
