import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { engine, sla } from "./mail-graph.mjs";
import { journal, initMail } from "./mail-store.mjs";
import { hash, gmail, pollPage, labels, applyStatus } from "./mail-gmail.mjs";
import { indexText, forgetText, verified } from "./mail-intelligence.mjs";
import { documents, example } from "./mail-demo.mjs";
import { departments } from "./inbox-triage.mjs";
import { mailCandidate } from "./improvement.mjs";

export async function mailService({
  db,
  tx,
  workspace,
  store: vault,
  findDag,
  saveDag,
  env = process.env,
  fixture = false,
  request = fetch,
}) {
  const key =
    env.RELAY_VAULT_KEY || (fixture ? randomBytes(32).toString("hex") : null);
  if (!key) throw Error("Configure vault before enabling mail");
  const open = (account) => journal({ db, tx, workspace, key, account });
  await tx(() => initMail(db));
  const demo = open("synthetic");
  const label = env.RELAY_MAIL_LABEL || (!fixture && env.RELAY_MAIL_LABEL_NAME==='RelayForge/Pilot' ? await vault.pilotLabel() : null),
    account = env.RELAY_MAIL_ACCOUNT?.toLowerCase();
  const pilot = !!(
    !fixture &&
    account &&
    /^Label_\d+$/.test(label) &&
    (await vault.binding("gmail_read"))
  );
  const live = pilot && env.RELAY_MAIL_STAGE === "review";
  const primary = pilot ? open("gmail:" + account) : null;
  const boxes = [demo, ...(primary ? [primary] : [])].map((store, i) => ({
    store,
    mail: engine(store, {
      source: i ? "gmail" : "synthetic",
      findDag,
      saveDag,
      live: i && live,
      binding: () => vault.binding("gmail"),
    }),
  }));
  let polling = false;
  async function client(cap) {
    if (!pilot) throw Error("Pilot inactive");
    const token = await vault.access(cap, await vault.binding(cap));
    const api = gmail(token, request, undefined, (i, status) =>
      tx(() => primary.log("retry." + status, i)),
    );
    const profile = await api("profile");
    if (profile.emailAddress?.toLowerCase() !== account)
      throw Error("Unexpected mailbox");
    if(env.RELAY_MAIL_LABEL_NAME){
      const target=await api('labels/'+label);
      if(target.type!=='user'||target.name!==env.RELAY_MAIL_LABEL_NAME)throw Error('Pilot label changed')
    }
    return api;
  }
  async function poll() {
    if (!pilot || polling) throw Error("Pilot unavailable");
    polling = true;
    try {
      const cursor = (await primary.get("cursor", label)) || {};
      if (cursor.blocked) throw Error("Acknowledge cursor error first");
      const api = await client("gmail_read");
      const next = await pollPage(
        api,
        cursor,
        async (input) => {
          const result = await boxes[1].mail.ingest(
            input,
            env.RELAY_MAIL_MODEL === "apple",
          );
          if (result.status === "dead_letter") throw Error("Review required");
        },
        label,
      );
      await tx(async () => {
        await primary.put("cursor", label, { ...next, checkedAt: Date.now() });
        await primary.log(
          next.reset ? "history.resync" : "history.page",
          hash(next),
        );
      });
    } catch (e) {
      await tx(async () => {
        const c = (await primary.get("cursor", label)) || {};
        await primary.put("cursor", label, {
          ...c,
          blocked: true,
          error: e.status || "context",
          at: Date.now(),
        });
        await primary.log("history.blocked", e.status || "context");
      });
      throw Error("Pilot blocked");
    } finally {
      polling = false;
    }
  }
  async function statusLabel(r, choice, proof) {
    if (
      !pilot ||
      env.RELAY_MAIL_LABEL_WRITES !== "approved" ||
      !labels.includes(choice) ||
      proof !== hash([r.id, choice]) ||
      r.status === "superseded"
    )
      throw Error("Label action disabled");
    const api = await client("gmail_labels");
    const message = r.thread.messages.at(-1).id;
    const metadata = await api("messages/" + message, { format: "minimal" });
    if (
      !metadata.labelIds?.includes(label) ||
      metadata.threadId !== r.thread.id
    )
      throw Error("Outside pilot");
    await tx(async () => {
      if (
        (await primary.get("label", proof)) ||
        (await primary.get("thread", hash(r.thread.id))) !== r.id
      )
        throw Error("Duplicate or stale action");
      await primary.put("label", proof, {
        status: "reserved",
        id: r.id,
        choice,
      });
      await primary.log("label.reserve", proof, "owner");
    });
    let status = "uncertain";
    try {
      const res = await applyStatus(api, message, choice, true);
      if (res.id === message) status = "confirmed";
    } catch {}
    await tx(async () => {
      await primary.put("label", proof, { status, id: r.id, choice });
      await primary.log("label." + status, proof);
    });
    return { status };
  }
  async function allowMail(run) {
    if (!live) return false;
    const r = await primary.get("case", run.mail.id);
    const a = run.review.action;
    return !!(
      r?.status === "terminal_review" &&
      r.run === run.id &&
      r.proof === run.mail.proof &&
      r.draft.target === a.target &&
      r.draft.text === a.text &&
      r.draft.subject === a.subject &&
      r.draft.threadId === a.threadId &&
      r.draft.inReplyTo === a.inReplyTo &&
      !a.attachment &&
      (await primary.get("thread", hash(r.thread.id))) === r.id &&
      (await verified(primary, r.cites, r.decision.department, r.thread.id))
    );
  }
  async function summary(store) {
    const rows = await store.list("case", 100000),
      now = Date.now(),
      day = rows.filter((r) => r.stamp > now - 86400000);
    const items = rows.map((r) => ({
      id: r.id,
      source: r.source,
      at: r.stamp,
      status: r.status,
      priority: r.decision?.priority,
      queues: r.queues,
      category: r.decision?.category,
      sla: sla(r, now),
      uncertain: r.uncertain,
    }));
    const latencies = day
      .map((r) => r.latencyMs)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const complaints = {};
    for (const r of day)
      if (r.decision?.intent === "complaint") {
        const k = r.decision.category;
        complaints[k] = (complaints[k] || 0) + 1;
      }
    const active = (await store.get("policy", "active")) || "mail-v1";
    const feedback = await store.list("feedback");
    const report = mailCandidate(active, feedback);
    return {
      total: items.length,
      items: items
        .sort((a, b) => (b.priority || 0) - (a.priority || 0))
        .slice(0, 2000),
      daily: day.length,
      complaints,
      errors: day.filter(
        (r) =>
          r.status === "dead_letter" ||
          r.decision?.modelStatus === "invalid_or_unavailable",
      ).length,
      p95:
        latencies[Math.max(0, Math.ceil(0.95 * latencies.length) - 1)] ?? null,
      modelAttempts: day.filter((r) => r.decision?.modelStatus).length,
      cost: null,
      active,
      feedback: feedback.length,
      report,
      sources: (await store.list("knowledge")).map(({ id, version }) => ({
        id,
        version,
      })),
    };
  }
  async function handle(op, data = {}, source = "synthetic") {
    if (!["synthetic", "gmail"].includes(source)) throw Error("Bad account");
    const box = boxes[source === "gmail" ? 1 : 0];
    if (!box) throw Error("Pilot inactive");
    const { store, mail } = box;
    if (op === "summary") {
      const cursor = pilot ? await primary.get("cursor", label) : null;
      return {
        ...(await summary(store)),
        pilot,
        live,
        labels:
          pilot &&
          env.RELAY_MAIL_LABEL_WRITES === "approved" &&
          !!(await vault.binding("gmail_labels")),
        blocked: pilot && !!cursor?.blocked,
        pollingEnabled: pilot && env.RELAY_MAIL_POLL === "enabled",
        polling: pilot && polling,
        lastSyncAt: cursor?.checkedAt || null,
      };
    }
    if (op === "retention") {
      const days = z.number().int().min(7).max(3650).parse(data.days);
      return tx(async () => {
        const rows = (await store.list("case", 100000))
          .filter(
            (r) =>
              r.stamp < Date.now() - days * 86400000 &&
              !r.run &&
              [
                "cancelled",
                "answered",
                "resolved",
                "superseded",
                "simulated",
              ].includes(r.status),
          )
          .slice(0, 100);
        const batch = hash([days, rows.map((r) => [r.id, r.digest, r.status])]);
        if (data.confirm === true) {
          if (batch !== data.batch) throw Error("Preview changed");
          for (const r of rows) {
            await store.put("retired", r.id, {
              id: r.id,
              digest: r.digest,
              at: r.thread.messages.at(-1).at,
            });
            for (const kind of ["case", "feedback", "checkpoint"])
              await store.remove(kind, r.id);
          }
          await store.log("retention", batch, "owner");
        }
        return { batch, count: rows.length };
      });
    }
    if (op === "verify") return { integrity: await store.verify() };
    if (op === "demo" && source === "synthetic") {
      for (const doc of documents)
        if (!(await demo.get("knowledge", doc.id))) await indexText(demo, doc);
      const stamp = Date.now(),
        batch = randomUUID();
      for (let i = 0; i < 6; i++) {
        const input = example(i, stamp - (i === 0 ? 3600000 : 0), batch);
        if (i === 4)
          await mail.ingest({ ...input, messages: input.messages.slice(0, 1) });
        await mail.ingest(input, data.model === true);
        if (i === 3) await mail.ingest(input);
      }
      await mail.maintain();
      return { ok: true };
    }
    if (op === "sample" && source === "synthetic") {
      const body = z.string().min(1).max(3000).parse(data.text);
      const id = randomUUID();
      return mail.ingest(
        {
          id,
          messages: [
            {
              id,
              from: "example@example.invalid",
              subject: "",
              body,
              at: Date.now(),
            },
          ],
        },
        data.model === true,
      );
    }
    if (op === "retry" && data.confirm === true) return mail.retry(data.id);
    if (op === "index") {
      await indexText(store, data.document);
      return { ok: true };
    }
    if (op === "delete" && data.confirm === true) {
      await forgetText(store, data.id);
      return { ok: true };
    }
    if (op === "poll" && source === "gmail" && data.confirm === true) {
      await poll();
      return { ok: true };
    }
    if (op === "recover" && source === "gmail" && data.confirm === true) {
      await tx(async () => {
        const c = await store.get("cursor", label);
        if (!c?.blocked) throw Error();
        await store.put("cursor", label, { ...c, blocked: false });
        await store.log("history.retry", label, "owner");
      });
      return { ok: true };
    }
    if (["promote", "rollback"].includes(op) && data.confirm === true)
      return tx(async () => {
        const active = (await store.get("policy", "active")) || "mail-v1",
          report = mailCandidate(active, await store.list("feedback"));
        if (
          active !== data.base ||
          (op === "promote" &&
            (!report.eligible || data.token !== report.token)) ||
          (op === "rollback" && active !== "mail-v2")
        )
          throw Error("Gate failed");
        const target = op === "promote" ? "mail-v2" : "mail-v1";
        await store.put("policy", "active", target);
        await store.put("evaluation", randomUUID(), { report, target, active });
        await store.log("policy." + op, [active, target, report], "owner");
        return { active: target };
      });
    const id = z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .parse(data.id),
      r = await store.get("case", id);
    if (!r) throw Error("Unknown case");
    if (op === "detail")
      return {
        ...r,
        labelOptions:
          source === "gmail"
            ? labels.map((name) => ({ name, proof: hash([id, name]) }))
            : [],
      };
    if (op === "label" && data.confirm === true && source === "gmail")
      return statusLabel(r, data.choice, data.proof);
    if (op === "review" && data.confirm === true)
      return mail.decide(id, data.proof, data.approve);
    if (op === "cancel" && data.confirm === true) {
      await mail.cancel(id);
      return { ok: true };
    }
    if (op === "feedback") {
      const corrected = z.enum(Object.keys(departments)).parse(data.category);
      await tx(async () => {
        await store.put("feedback", id, {
          id,
          corrected,
          original: r.decision?.category,
          spanish: /\b(factura|pago|reembolso)\b/i.test(
            r.thread.messages.at(-1).body,
          ),
        });
        await store.log("correction", [id, corrected], "owner");
      });
      return { ok: true };
    }
    throw Error("Unknown mail operation");
  }
  async function preflight(run) {
    if (!(await allowMail(run))) return false;
    const api = await client("gmail_read");
    const t = await api("threads/" + run.mail.threadId, { format: "minimal" });
    const r = await primary.get("case", run.mail.id);
    return (
      t.id === run.mail.threadId &&
      t.messages.some((m) => m.labelIds?.includes(label)) &&
      hash(t.messages.map((m) => m.id).sort()) ===
        hash(r.thread.messages.map((m) => m.id).sort())
    );
  }
  return {
    handle,
    async intakeNode() {
      if (!pilot) throw Error('Pilot inactive');
      if (polling) return null;
      await poll();
      const rows=await primary.list('case',100000);
      return {total:rows.length,review:rows.filter(r=>r.status==='manual_review').length,quarantine:rows.filter(r=>r.status==='quarantined').length,drafts:rows.filter(r=>r.status==='review').length};
    },
    allowMail,
    preflight,
    async tick() {
      for (const { mail } of boxes) await mail.maintain();
      if (
        pilot &&
        env.RELAY_MAIL_POLL === "enabled" &&
        !(await primary.get("cursor", label))?.blocked
      )
        await poll();
    },
  };
}
