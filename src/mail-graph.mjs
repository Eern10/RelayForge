import {
  StateGraph,
  Annotation,
  interrupt,
  Command,
} from "@langchain/langgraph";
import { z } from "zod";
import { hash } from "./mail-gmail.mjs";
import { normalizeThread, baseline } from "./inbox-triage.mjs";
import { MailSaver } from "./mail-store.mjs";
import {
  ScopedSearch,
  draft,
  verified,
  risk,
  versions,
  analyze,
} from "./mail-intelligence.mjs";
import workflow from "./mail-workflow.json" with { type: "json" };
import { createDagRun, stepDag } from "../public/dag.mjs";
import { reviewedMailAction } from "./attachments.mjs";
import { mailPolicy } from "./improvement.mjs";
export function validateExport(input) {
  if (hash(input) !== hash(workflow))
    throw Error("Unapproved workflow definition");
  return input;
}
const State = z
  .object({
    id: z.string().length(64),
    thread: z
      .object({
        id: z.string(),
        messages: z
          .array(
            z
              .object({
                id: z.string(),
                at: z.number(),
                body: z.string(),
                from: z.string(),
                subject: z.string(),
                direction: z.enum(["outbound", "inbound"]),
              })
              .passthrough(),
          )
          .min(1)
          .max(20),
      })
      .passthrough(),
    status: z.string(),
    trace: z.array(z.string()),
    policy: z.string(),
    source: z.enum(["synthetic", "gmail"]),
    useModel: z.boolean(),
  })
  .passthrough();
const stages = Annotation.Root({ record: Annotation() });
const latest = (r) => r.thread.messages.at(-1);
const makeId = (scope, id) => hash([scope, id, "decision", workflow.version]);
export const sla = (r, now) =>
  !r.due
    ? "inactive"
    : now >= r.due
      ? "overdue"
      : now >= r.warn
        ? "approaching"
        : "on time";
function plan(r) {
  const m = latest(r),
    p = r.decision.priority,
    minutes = p >= 90 ? 30 : p >= 70 ? 120 : p >= 40 ? 480 : 1440;
  return {
    tier: minutes + " min",
    due: m.at + minutes * 60000,
    warn: m.at + minutes * 48000,
  };
}
export function replyRun(r, binding) {
  const d = r.draft;
  if (
    !binding ||
    !/^<[^<>\s]{1,100}@[^<>\s]{1,100}>$/.test(d.inReplyTo) ||
    !/^[a-f0-9]+$/i.test(d.threadId) ||
    d.attachments.length
  )
    throw Error("Invalid reply binding");
  const node = {
    type: "gmail",
    id: "reply",
    x: 200,
    y: 80,
    target: d.target,
    subject: d.subject,
    text: d.text,
  };
  const graph = {
    nodes: [{ id: "start", type: "trigger", x: 0, y: 80 }, node],
    edges: [{ id: "send", from: "start", to: "reply", when: "always" }],
  };
  let run = createDagRun(graph, { priority: "standard", timeout: false });
  run = stepDag(stepDag(run));
  if (run.status !== "waiting_review") throw Error("No review");
  run.mail = {
    id: r.id,
    binding,
    threadId: d.threadId,
    inReplyTo: d.inReplyTo,
    proof: r.proof,
  };
  run.review.action = reviewedMailAction(
    node,
    run.steps.reply.output,
    run.mail,
  );
  run.version = "mail-v1";
  return run;
}
export function engine(
  store,
  {
    source = "synthetic",
    saveDag,
    findDag,
    binding,
    infer,
    live = false,
    now = Date.now,
  } = {},
) {
  const { tx, get, put, log, list } = store;
  const saver = new MailSaver(store);
  async function stage(r) {
    if (source !== "gmail") return { status: "simulation_complete" };
    if (!live) throw Error("Live staging disabled");
    return tx(async () => {
      const current = await get("case", r.id);
      if (current?.run) return { run: current.run, status: "terminal_review" };
      if (
        current?.status !== "review" ||
        current.proof !== r.proof ||
        !(await verified(store, r.cites, r.decision.department, r.thread.id))
      )
        throw Error("Stale draft");
      const run = replyRun(r, await binding());
      await saveDag(run);
      await put("case", r.id, {
        ...current,
        run: run.id,
        status: "terminal_review",
      });
      await log("staged", [r.id, run.id, r.proof], "owner");
      return { run: run.id, status: "terminal_review" };
    });
  }
  const actions = {
    ingest: () => ({}),
    normalize: (r) => ({
      conversation:
        latest(r).direction === "outbound"
          ? "answered"
          : /\b(?:resolved now|issue is resolved|please close)\b/i.test(
                latest(r).body,
              )
            ? "resolved"
            : r.thread.messages.some((m) => m.direction === "outbound")
              ? "reopened"
              : "unanswered",
    }),
    risk: (r) => {
      const unsafe =
        r.risk ||
        r.files.some((f) => f.risk) ||
        r.thread.messages.some(
          (m) =>
            risk(m.from + " " + m.body + " " + m.subject) ||
            /[\r\n]/.test(m.from) ||
            !/^[^\s@,<>]+@[\w.-]+\.[a-z]+$/i.test(m.from),
        ) ||
        (latest(r).direction === "inbound" &&
          baseline(r.thread).security === "quarantined");
      return { unsafe: !!unsafe };
    },
    quarantine: () => ({
      status: "quarantined",
      queues: ["Security"],
      decision: {
        category: "security",
        priority: 100,
        reasons: ["Untrusted content, sender or attachment"],
      },
    }),
    classify: async (r) => {
      const decision = await analyze(r.thread, r.useModel, infer);
      return { decision: mailPolicy(decision, latest(r).body, r.policy) };
    },
    retrieve: async (r) => ({
      cites: (
        await new ScopedSearch(
          store,
          r.decision.department,
          r.thread.id,
        ).invoke(latest(r).body)
      ).map(({ metadata, pageContent }) => ({ metadata, pageContent })),
    }),
    verify: async (r) => ({
      grounded: await verified(
        store,
        r.cites,
        r.decision.department,
        r.thread.id,
      ),
    }),
    score: (r) => plan(r),
    route: (r) => ({
      queues: [
        r.decision.department,
        ...(r.decision.category === "incident" &&
        /invoice|payment|paid/i.test(latest(r).body)
          ? ["Finance"]
          : []),
        ...(r.decision.priority >= 90 ? ["Escalation"] : []),
      ],
    }),
    manual: (r) => ({
      status: "manual_review",
      ...plan(r),
      queues: [...new Set([...(r.queues || []), "Manual review"])],
    }),
    draft: (r) => {
      const d = draft(r);
      return {
        draft: d,
        proof: hash([r.id, d, r.cites, r.policy]),
        status: "review",
      };
    },
    approval: (r) => {
      const result = interrupt({ review: r.proof });
      return {
        approved: result === r.proof,
        status: result === r.proof ? "approved" : "cancelled",
      };
    },
    dispatch: stage,
    receipt: (r) =>
      r.run ? { outcome: interrupt({ run: r.run }) } : { outcome: "simulated" },
    followup: (r) =>
      ["resolved", "answered"].includes(r.conversation)
        ? { status: r.conversation, due: null }
        : r.outcome
          ? { status: r.outcome, due: null }
          : r.status === "cancelled"
            ? { due: null }
            : {},
  };
  const choose = {
    risk: (r) =>
      r.unsafe
        ? "unsafe"
        : ["resolved", "answered"].includes(r.conversation)
          ? "outbound"
          : "ok",
    classify: (r) => (r.decision.status === "routed" ? "ok" : "abstain"),
    route: (r) => (r.grounded ? "grounded" : "missing"),
    approval: (r) => (r.approved ? "approved" : "cancel"),
  };
  const flow = new StateGraph(stages);
  for (const name of workflow.nodes)
    flow.addNode(name, async ({ record }) => {
      const r = State.parse(record),
        delta = await actions[name](r);
      return {
        record: State.parse({ ...r, ...delta, trace: [...r.trace, name] }),
      };
    });
  for (const [from, to] of Object.entries(workflow.connections)) {
    if (typeof to === "string") flow.addEdge(from, to);
    else
      flow.addConditionalEdges(from, ({ record }) => choose[from](record), to);
  }
  const app = flow.compile({ checkpointer: saver });
  const config = (id) => ({
    configurable: { thread_id: id },
    recursionLimit: workflow.maxSteps,
    durability: "sync",
    signal: AbortSignal.timeout(110000),
  });
  const busy = new Set();
  async function execute(input, id) {
    if (busy.has(id)) throw Error("Already processing");
    busy.add(id);
    const start = performance.now();
    try {
      const result = await app.invoke(input, config(id));
      const r =
        result.record ||
        (await saver.getTuple(config(id))).checkpoint.channel_values.record;
      return await tx(async () => {
        const current = await get("case", id);
        if (!current || ["superseded", "cancelled"].includes(current.status))
          return current;
        const saved = {
          ...r,
          reminders: current.reminders || [],
          latencyMs: Math.round(performance.now() - start),
          stamp: now(),
        };
        await put("case", id, saved);
        await log(saved.status, [id, hash(saved)]);
        return saved;
      });
    } catch (e) {
      await tx(async () => {
        const c = await get("case", id);
        if (c && c.status === "processing") {
          await put("case", id, { ...c, status: "dead_letter" });
          await log("dead_letter", id);
        }
      });
      throw e;
    } finally {
      busy.delete(id);
    }
  }
  async function ingest(raw, useModel = false) {
    if (!Array.isArray(raw?.messages) || !raw.messages.length)
      throw Error("Missing messages");
    const sorted = [...raw.messages].sort(
      (a, b) => a.at - b.at || a.id.localeCompare(b.id),
    );
    const last = sorted.at(-1),
      out = last.direction === "outbound";
    const thread = normalizeThread({
      id: raw.id,
      messages: sorted.map((m) =>
        out && m === last ? { ...m, direction: "inbound" } : m,
      ),
    });
    if (out) thread.messages.at(-1).direction = "outbound";
    const id = makeId(store.scope, last.id),
      digest = hash([thread, last.ref, raw.risk, raw.files]);
    const prior = await tx(async () => {
      const tomb = await get("retired", id);
      if (tomb) {
        if (tomb.digest !== digest) throw Error("Retired message conflict");
        return { ...tomb, status: "retired" };
      }
      const existing = await get("case", id);
      if (existing) {
        if (existing.digest !== digest) throw Error("Conflicting message");
        return existing;
      }
      const head = await get("thread", hash(thread.id));
      if (head) {
        const c = await get("case", head);
        if (!c && (await get("retired", head))?.at >= last.at)
          throw Error("Retired context");
        if (c && latest(c).at >= last.at) throw Error("Out of order");
        if (c) {
          if (c.run) {
            const run = await findDag(c.run);
            if (["waiting_review", "authorized"].includes(run.status)) {
              run.status = "cancelled";
              delete run.review;
              await saveDag(run);
            }
          }
          await put("case", head, { ...c, status: "superseded", due: null });
          await log("invalidate", head);
        }
      }
      const row = {
        id,
        digest,
        thread,
        ref: last.ref || "",
        risk: !!raw.risk,
        files: raw.files || [],
        source,
        useModel,
        policy: (await get("policy", "active")) || "mail-v1",
        versions,
        trace: [],
        stamp: now(),
        status: "processing",
      };
      await put("case", id, row);
      await put("thread", hash(thread.id), id);
      await log("admit", id);
    });
    if (prior) return { ...prior, duplicate: true };
    return execute({ record: await get("case", id) }, id);
  }
  async function decide(id, proof, approve) {
    const r = await get("case", id);
    if (
      r?.status !== "review" ||
      r.proof !== proof ||
      typeof approve !== "boolean" ||
      (approve &&
        (!(await verified(
          store,
          r.cites,
          r.decision.department,
          r.thread.id,
        )) ||
          (source === "gmail" && !live)))
    )
      throw Error("Review unavailable");
    await tx(() =>
      log(approve ? "review.accept" : "review.cancel", id, "owner"),
    );
    return execute(new Command({ resume: approve ? proof : "cancel" }), id);
  }
  async function maintain() {
    const rows = await list("case", 100000);
    for (const r of rows) {
      if (busy.has(r.id)) continue;
      if (r.status === "processing") {
        const cp = await saver.getTuple(config(r.id));
        await execute(cp ? null : { record: r }, r.id);
        continue;
      }
      if (r.run && r.status === "terminal_review") {
        const cp = await saver.getTuple(config(r.id));
        if (cp?.checkpoint.channel_values.record?.status === "approved") {
          await execute(null, r.id);
          continue;
        }
        const run = await findDag(r.run);
        if (
          ["succeeded", "failed", "uncertain", "cancelled"].includes(run.status)
        ) {
          if (run.status === "uncertain" && r.uncertain) continue;
          await tx(() =>
            log("outbox." + run.status, [r.id, run.steps.reply.receipt]),
          );
          if (run.status !== "uncertain")
            await execute(new Command({ resume: run.status }), r.id);
          else if (!r.uncertain)
            await tx(() => put("case", r.id, { ...r, uncertain: true }));
          continue;
        }
      }
      const level = sla(r, now());
      if (
        ["approaching", "overdue"].includes(level) &&
        !r.reminders?.includes(level)
      )
        await tx(async () => {
          const c = await get("case", r.id);
          if (!c?.due || c.reminders?.includes(level)) return;
          await put("case", r.id, {
            ...c,
            reminders: [...(c.reminders || []), level],
            followup:
              "Following up on your earlier request. Is assistance still needed?",
          });
          await log("reminder." + level, r.id);
        });
    }
  }
  return {
    ingest,
    decide,
    maintain,
    app,
    config,
    async retry(id) {
      const r = await tx(async () => {
        const current = await get("case", id);
        if (
          current?.status !== "dead_letter" ||
          current.run ||
          (current.retries || 0) >= 3 ||
          (await get("thread", hash(current.thread.id))) !== id
        )
          throw Error("Retry unavailable");
        const next = {
          ...current,
          status: "processing",
          retries: (current.retries || 0) + 1,
        };
        await put("case", id, next);
        await store.remove("checkpoint", id);
        await log("retry", id, "owner");
        return next;
      });
      return execute({ record: r }, id);
    },
    async cancel(id) {
      await tx(async () => {
        const r = await get("case", id);
        if (
          !r ||
          r.run ||
          !["processing", "review", "manual_review", "dead_letter"].includes(
            r.status,
          )
        )
          throw Error("Cannot cancel");
        await put("case", id, { ...r, status: "cancelled", due: null });
        await log("cancel", id, "owner");
      });
    },
  };
}
