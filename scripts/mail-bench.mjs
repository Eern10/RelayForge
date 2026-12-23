import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import data from "../test/mail-heldout.json" with { type: "json" };
import { database } from "../src/database.mjs";
import { install } from "../src/governance.mjs";
import { initMail, journal } from "../src/mail-store.mjs";
import { engine } from "../src/mail-graph.mjs";
import { documents } from "../src/mail-demo.mjs";
import { indexText, ScopedSearch } from "../src/mail-intelligence.mjs";
import { departments } from "../src/inbox-triage.mjs";
const item = (i) => {
  const row = data[i % data.length];
  return {
    id: "bench-" + i,
    messages: row.messages.map((m, j) => ({
      ...m,
      id: "item-" + i + "-" + j,
      at: 1700000000000 + j,
      subject: "",
      from:
        m.direction === "inbound"
          ? "user@example.invalid"
          : "desk@example.invalid",
    })),
  };
};
async function start(file) {
  const d = await database({ RELAY_DB: file });
  await install(d, {});
  await initMail(d.db);
  const store = journal({
    ...d,
    workspace: "demo",
    account: "test",
    key: "cd".repeat(32),
  });
  return { store, db: d.db, mail: engine(store) };
}
if (process.argv[2] === "--crash") {
  const { store } = await start(process.argv[3]);
  for (const doc of documents) await indexText(store, doc);
  const put = store.put;
  let n = 0;
  const fail = engine({
    ...store,
    put: async (...args) => {
      if (args[0] === "checkpoint" && ++n === 8) process.exit(77);
      return put(...args);
    },
  });
  await fail.ingest(item(0));
  throw Error("Crash hook missed");
}
const dir = mkdtempSync(join(tmpdir(), "rf-mail-")),
  path = join(dir, "drill.sqlite");
try {
  const crash = spawnSync(
    process.execPath,
    [process.argv[1], "--crash", path],
    { timeout: 30000 },
  );
  assert.equal(crash.status, 77);
  const restart = performance.now(),
    { mail, store, db } = await start(path);
  await mail.maintain();
  const recovered = (await store.list("case"))[0];
  assert.equal(recovered.status, "review");
  const recoveryMs = performance.now() - restart,
    times = [],
    matrix = {},
    counts = {},
    total = 1000,
    concurrency = 8;
  let next = 0,
    duplicates = 0,
    correct = 0,
    unsupported = 0,
    drafts = 0;
  const startTime = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < total) {
        const i = next++,
          input = item(i),
          at = performance.now();
        const r = await mail.ingest(input);
        times.push(performance.now() - at);
        if (i % 20 === 0) {
          const replay = await mail.ingest(input);
          assert.ok(replay.duplicate);
          duplicates++;
        }
        counts[r.status] = (counts[r.status] || 0) + 1;
        if (r.draft) {
          drafts++;
          if (
            !r.cites?.length ||
            !r.draft.text.endsWith(r.cites[0].pageContent)
          )
            unsupported++;
        }
        if (i < data.length) {
          const actual = r.decision.category,
            expected = data[i].expected;
          matrix[expected] ??= {};
          matrix[expected][actual] = (matrix[expected][actual] || 0) + 1;
          if (actual === expected) correct++;
        }
      }
    }),
  );
  const ms = performance.now() - startTime;
  const results = await store.list("case");
  const unique = new Set(results.map((r) => r.id)).size;
  assert.equal(unique, total);
  assert.ok(await store.verify());
  const metrics = {};
  for (const c of Object.keys(departments)) {
    const tp = matrix[c][c] || 0,
      predicted = Object.values(matrix).reduce(
        (n, row) => n + (row[c] || 0),
        0,
      );
    metrics[c] = {
      precision: predicted ? tp / predicted : null,
      recall: tp / Object.values(matrix[c]).reduce((a, b) => a + b),
    };
  }
  const queries = [
    ["billing", 0],
    ["invoice", 0],
    ["refund", 0],
    ["downtime", 1],
    ["production outage", 1],
    ["offline", 1],
    ["login", 2],
    ["locked", 2],
    ["forgot sign-in", 2],
    ["weather", null],
    ["company picnic", null],
    ["time off", null],
  ];
  let returned = 0,
    hits = 0;
  for (const [query, index] of queries) {
    const docs = await new ScopedSearch(
      store,
      documents[index ?? 0].department,
      "sample",
    ).invoke(query);
    returned += docs.length;
    if (docs.some((d) => d.metadata.id === "demo-" + index)) hits++;
  }
  times.sort((a, b) => a - b);
  console.log(
    JSON.stringify(
      {
        type: "synthetic SQLite, real LangGraph + local concept retrieval, rules only, no provider delivery",
        node: process.version,
        concurrency,
        total,
        ms,
        perSecond: (total * 1000) / ms,
        p50: times[499],
        p95: times[949],
        crashExit: crash.status,
        recoveryMs,
        replayed: duplicates + 1,
        lost: total - unique,
        duplicateDecisions: results.length - unique,
        counts,
        heldout: {
          n: data.length,
          correct,
          accuracy: correct / data.length,
          matrix,
          metrics,
        },
        retrieval: {
          queries: queries.length,
          precision: hits / returned,
          recall: hits / 9,
        },
        drafts,
        unsupportedQuotation: unsupported,
      },
      null,
      2,
    ),
  );
  db.close();
} finally {
  rmSync(dir, { recursive: true, force: true });
}
