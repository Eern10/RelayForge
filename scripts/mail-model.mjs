import { database } from "../src/database.mjs";
import { install } from "../src/governance.mjs";
import { journal, initMail } from "../src/mail-store.mjs";
import { engine } from "../src/mail-graph.mjs";
import { indexText } from "../src/mail-intelligence.mjs";
import { documents, example } from "../src/mail-demo.mjs";
const d = await database({ RELAY_DB: ":memory:" });
await install(d, {});
await initMail(d.db);
const store = journal({
  ...d,
  account: "model",
  key: "aa".repeat(32),
  workspace: "synthetic",
});
for (const doc of documents) await indexText(store, doc);
const mail = engine(store);
for (const i of [0, 1, 3]) {
  const r = await mail.ingest(example(i), true);
  console.log(
    JSON.stringify({
      synthetic: i,
      route: r.status,
      model: r.decision.modelStatus,
      trace: r.trace,
      citations: r.cites?.length || 0,
    }),
  );
}
d.db.close();
