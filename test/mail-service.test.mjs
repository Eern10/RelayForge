import test from "node:test";
import assert from "node:assert/strict";
import { database } from "../src/database.mjs";
import { install } from "../src/governance.mjs";
import { mailService } from "../src/mail-service.mjs";
test("private mail service: demo isolation, labelled correction, holdout and rollback", async (t) => {
  const d = await database({ RELAY_DB: ":memory:" });
  t.after(() => d.db.close());
  const workspace = await install(d, {});
  const { handle } = await mailService({ ...d, workspace, fixture: true });
  await assert.rejects(handle("summary", {}, "gmail"));
  await handle("demo");
  const summary = await handle("summary");
  assert.equal(summary.items.length, 7);
  assert.equal(
    summary.items.filter((x) => x.status === "quarantined").length,
    2,
  );
  assert.equal(summary.report.eligible, false);
  await assert.rejects(
    handle("promote", {
      base: "mail-v1",
      confirm: true,
      token: summary.report.token,
    }),
  );
  const item = await handle("sample", { text: "Necesito factura" });
  await handle("feedback", { id: item.id, category: "billing" });
  const { report } = await handle("summary");
  assert.equal(report.eligible, true);
  await assert.rejects(
    handle("promote", { base: "mail-v1", token: report.token }),
  );
  await handle("promote", {
    base: "mail-v1",
    token: report.token,
    confirm: true,
  });
  assert.equal(
    (await handle("sample", { text: "Falta factura" })).decision.category,
    "billing",
  );
  assert.equal((await handle("detail", { id: item.id })).policy, "mail-v1");
  await handle("rollback", { base: "mail-v2", confirm: true });
  assert.equal((await handle("summary")).active, "mail-v1");
});

test("pilot mock verifies account, scoped source, staged thread freshness, reminders and duplicate label fences", async (t) => {
  const d = await database({ RELAY_DB: ":memory:" });
  t.after(() => d.db.close());
  const workspace = await install(d, {});
  const env = {
    RELAY_VAULT_KEY: "fa".repeat(32),
    RELAY_MAIL_ACCOUNT: "unit@example.invalid",
    RELAY_MAIL_STAGE: "review",
    RELAY_MAIL_POLL: "enabled",
    RELAY_MAIL_LABEL: "Label_1",
    RELAY_MAIL_LABEL_WRITES: "approved",
  };
  let run,
    modified = 0,
    stale = false,
    wrong = true;
  const msg = {
    id: "bc7",
    threadId: "fed",
    labelIds: ["Label_1"],
    internalDate: "123456",
    payload: {
      mimeType: "text/plain",
      headers: [
        { name: "Subject", value: "Payment" },
        { name: "From", value: "case@example.invalid" },
        { name: "Message-ID", value: "<test@example.invalid>" },
      ],
      body: {
        data: Buffer.from("Please check my payment.").toString("base64url"),
      },
    },
  };
  const request = async (url, opt) => {
    const path = url.pathname.split("/me/").pop();
    if (path === "profile")
      return Response.json({
        emailAddress: wrong ? "wrong@example.invalid" : env.RELAY_MAIL_ACCOUNT,
        historyId: "10",
      });
    if (path === "messages") return Response.json({ messages: [msg] });
    if (path === "messages/bc7") return Response.json(msg);
    if (path === "labels")
      return Response.json({
        labels: [{ id: "Label_2", name: "RelayForge/Urgent", type: "user" }],
      });
    if (path === "messages/bc7/modify") {
      modified++;
      assert.deepEqual(JSON.parse(opt.body), { addLabelIds: ["Label_2"] });
      return Response.json({ id: "bc7" });
    }
    if (path === "threads/fed")
      return Response.json({
        id: "fed",
        messages: stale ? [msg, { id: "abc" }] : [msg],
      });
    throw Error("Unexpected request");
  };
  const service = await mailService({
    ...d,
    workspace,
    env,
    request,
    findDag: async () => run,
    saveDag: async (x) => {
      run = x;
    },
    store: { binding: async (p) => p, access: async () => "mock" },
  });
  const call = (op, data) => service.handle(op, data, "gmail");
  await assert.rejects(call("poll", { confirm: true }));
  assert.equal((await call("summary")).blocked, true);
  wrong = false;
  await call("recover", { confirm: true });
  await call("index", {
    document: {
      approved: true,
      id: "a",
      department: "Finance",
      version: 1,
      text: "Payment issues require an invoice number.",
    },
  });
  await service.tick();
  const synced = await call("summary");
  assert.equal(synced.pollingEnabled, true);
  assert.ok(synced.lastSyncAt);
  assert.equal(synced.live, true);
  assert.equal(synced.items.length, 1);
  assert.equal(run, undefined);
  const id = synced.items[0].id;
  await assert.rejects(service.handle("detail", { id }, "synthetic"));
  const r = await call("detail", { id });
  assert.equal(r.status, "review");
  const { name: choice, proof } = r.labelOptions[1];
  await assert.rejects(call("label", { choice, proof, id }));
  await call("label", { choice, proof, id, confirm: true });
  await assert.rejects(call("label", { choice, proof, id, confirm: true }));
  assert.equal(modified, 1);
  await call("review", { id, proof: r.proof, approve: true, confirm: true });
  assert.equal(run.status, "waiting_review");
  assert.equal(await service.preflight(run), true);
  stale = true;
  assert.equal(await service.preflight(run), false);
  assert.equal((await call("retention", { days: 90 })).count, 0);
  await assert.rejects(
    call("retention", { days: 90, confirm: true, batch: "wrong" }),
  );
});
test("manual retention respects stale batches, removes closed history and leaves dedup tombstones", async (t) => {
  const d = await database({ RELAY_DB: ":memory:" });
  t.after(() => d.db.close());
  const workspace = await install(d, {});
  const { handle } = await mailService({ ...d, workspace, fixture: true });
  const item = await handle("sample", { text: "Thanks" });
  await handle("cancel", { id: item.id, confirm: true });
  const real = Date.now;
  Date.now = () => real() + 100 * 86400000;
  try {
    const { count, batch } = await handle("retention", { days: 90 });
    assert.equal(count, 1);
    await assert.rejects(
      handle("retention", { days: 90, confirm: true, batch: "invalid" }),
    );
    await handle("retention", { days: 90, confirm: true, batch });
    await assert.rejects(handle("detail", { id: item.id }));
    assert.equal(
      d.db
        .prepare("SELECT count(*) n FROM mail_items WHERE kind='retired'")
        .get().n,
      1,
    );
    assert.equal(
      d.db
        .prepare("SELECT count(*) n FROM mail_items WHERE kind='checkpoint'")
        .get().n,
      0,
    );
  } finally {
    Date.now = real;
  }
});
