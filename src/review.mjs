import {audit} from './governance.mjs';
import { database } from './database.mjs';
import { createInterface } from 'node:readline/promises';
import { decideWrite } from './outbox.mjs';
import { vault } from './providers.mjs';
const { db, tx, clock } = await database();
const store = await vault(db);
const id = process.argv[2];
const query = db.prepare(
  "SELECT state FROM dag_runs WHERE json_extract(state,'$.status') IN ('waiting_review','uncertain') ORDER BY created",
);
const pending = (await query.all()).map((x) => JSON.parse(x.state));
if (!id) {
  for (const r of pending) console.log(r.id, r.status, r.review.action.type);
  console.log(pending.length + ' pending. Run npm run review -- RUN_ID to inspect.');
  process.exit(0);
}
const run = pending.find((r) => r.id === id);
if (!run || !process.stdin.isTTY) throw Error('Select a pending run from an interactive terminal.');
const { action, node } = run.review,
  binding = await store.binding(action.type);
const uncertain = run.status === 'uncertain';
console.log(
  'Run',
  id,
  'version',
  run.version,
  'node',
  node,
  'connection',
  (run.review.binding || binding || 'missing').slice(0, 8),
);
console.log(
  JSON.stringify(action, null, 2).replace(
    /[^\x20-\x7e\n]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  ),
);
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const decision = await terminal.question(
  uncertain
    ? 'Check provider first. Type confirmed or abandon (never resends): '
    : 'Type approve to perform this live write or decline to reject: ',
);
terminal.close();
const status = await tx(async () => {
  const row = await db.prepare('SELECT state FROM dag_runs WHERE id=?').get(id);
  if (row.state !== JSON.stringify(run) || (await store.binding(action.type)) !== binding)
    throw Error('Run or account changed. Review again.');
  if(run.mail&&decision==='approve'&&(run.mail.binding!==binding||process.env.RELAY_MAIL_STAGE!=='review'))throw Error('Mail approval disabled or account has changed');
  const result = decideWrite(run, decision, binding, await clock());
  await db.prepare('UPDATE dag_runs SET state=? WHERE id=?').run(JSON.stringify(result), id);
  if(uncertain)await db.prepare('UPDATE rf_effects SET status=?,updated=? WHERE item=?').run(decision,await clock(),id+':'+node);
  await audit(db,'terminal','delivery.'+decision,id);
  return result.status;
});
console.log('Recorded:', status);
