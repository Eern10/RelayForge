// Offline, one-way bootstrap. Never modifies the source or overwrites existing tables.
import { DatabaseSync } from 'node:sqlite';
import { database } from '../src/database.mjs';

if (!process.env.RELAY_PG_URL || !process.argv[2])
  throw Error('Provide RELAY_PG_URL and a SQLite backup path');
const source = new DatabaseSync(process.argv[2], { readOnly: true });
source.exec('BEGIN');
const { db, tx } = await database();
try {
  const tables = {
    revisions: 'id SERIAL PRIMARY KEY,created BIGINT NOT NULL,graph TEXT NOT NULL',
    prefs: 'key TEXT PRIMARY KEY,value TEXT NOT NULL',
    deliveries: 'event TEXT PRIMARY KEY,run TEXT NOT NULL',
    runs: 'id TEXT PRIMARY KEY,state TEXT NOT NULL,created BIGINT NOT NULL',
    dag_runs: 'id TEXT PRIMARY KEY,state TEXT NOT NULL,created BIGINT NOT NULL',
    oauth: 'provider TEXT PRIMARY KEY,binding TEXT,secret TEXT',
  };
  if(source.prepare("SELECT name FROM sqlite_master WHERE name='rf_space'").get()){
    if(source.prepare("SELECT version FROM rf_space WHERE slot=1").get()?.version!==1)throw Error('Unsupported source schema');
    Object.assign(tables,{
      rf_space:'slot INTEGER PRIMARY KEY,workspace TEXT NOT NULL,version INTEGER NOT NULL',
      rf_members:'name TEXT PRIMARY KEY,role TEXT NOT NULL',
      rf_audit:'event TEXT PRIMARY KEY,at BIGINT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,subject TEXT NOT NULL',
      rf_effects:'item TEXT PRIMARY KEY,run TEXT NOT NULL,node TEXT NOT NULL,status TEXT NOT NULL,updated BIGINT NOT NULL'
    });
  }
  if(source.prepare("SELECT name FROM sqlite_master WHERE name='mail_items'").get()){
    if(!process.env.RELAY_VAULT_KEY&&source.prepare('SELECT 1 FROM mail_items LIMIT 1').get())throw Error('Preserve mail recovery key');
    Object.assign(tables,{
      mail_items:'scope TEXT,kind TEXT,item TEXT,stamp BIGINT,value TEXT NOT NULL',
      mail_chain:'scope TEXT,seq BIGINT,stamp BIGINT,actor TEXT,action TEXT,ref TEXT,proof TEXT'
    })
  }
  const counts = await tx(async () => {
    const result = {};
    for (const [table, columns] of Object.entries(tables)) {
      const names = columns.split(',').map((c) => c.split(' ')[0]);
      await db.exec('CREATE TABLE ' + table + '(' + columns + ')');
      if(table==='mail_items')await db.exec('CREATE UNIQUE INDEX mail_key ON mail_items(scope,kind,item)');
      if(table==='mail_chain')await db.exec('CREATE UNIQUE INDEX mail_seq ON mail_chain(scope,seq)');
      const insert = db.prepare('INSERT INTO ' + table + ' VALUES(' + names.map(() => '?').join(',') + ')');
      result[table] = 0;
      for (const row of source.prepare('SELECT ' + names.join(',') + ' FROM ' + table).iterate()) {
        if (table === 'dag_runs') {
          const r = JSON.parse(row.state);
          if (!['succeeded', 'failed', 'waiting_review', 'waiting_approval', 'uncertain', 'cancelled'].includes(r.status))
            throw Error('Drain active jobs and reconcile authorized writes before migration');
        }
        if (table === 'prefs' && ['schedule', 'published'].includes(row.key)) row.value = 'null';
        await insert.run(...names.map((n) => row[n]));
        result[table]++;
      }
    }
    if (result.oauth && !process.env.RELAY_VAULT_KEY) throw Error('Preserve the original vault key');
    await db.exec("SELECT setval('revisions_id_seq',COALESCE(MAX(id),1),MAX(id) IS NOT NULL) FROM revisions");
    return result;
  });
  console.log('Imported records. Scheduling and publication are disabled.', counts);
} finally {
  source.close();
  await db.close();
}
