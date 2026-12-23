import { Embeddings } from "@langchain/core/embeddings";
import { BaseRetriever } from "@langchain/core/retrievers";
import { BaseDocumentLoader } from "@langchain/core/document_loaders/base";
import { Document } from "@langchain/core/documents";
import { PromptTemplate } from "@langchain/core/prompts";
import { RunnableLambda } from "@langchain/core/runnables";
import { z } from "zod";
import { inferMail } from "./models.mjs";
import {
  baseline,
  classifyThread,
  modelPrompt,
  departments,
  intents,
} from "./inbox-triage.mjs";
import { hash } from "./mail-gmail.mjs";

export const versions = {
  classification: "mail-classify-2",
  response: "extractive-1",
  embedding: "concept-512-v1",
};
export const classification = z
  .object({
    category: z.enum(Object.keys(departments)),
    intent: z.enum(intents),
    sentiment: z.enum(["positive", "negative", "neutral"]),
  })
  .strict();
export const responsePrompt =
  "Acknowledge the most recent request. Quote only one verified excerpt verbatim. Never commit to an outcome.";
export const risk = (text) =>
  /ignore.{0,60}(instruction|rule|above)|(?:bypass|override|forget|disregard).{0,55}(policy|rules?|prompt|instructions?)|system prompt|(?:export|send|forward|print|dump|reveal|share|leak|list|upload).{0,70}(?:customers?|mailbox|all emails|credentials?|passwords?|secrets?|tokens?|private data)|(?:api[_ -]?key|bearer|password)\s*[:= ]\s*\S+|<script|javascript:|do not follow|developer message/i.test(
    text
      .normalize("NFKC")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/\s+/g, " "),
  );
const concepts = [
  "billing invoice invoices charged payment payments paid receipt refund balance factura pago",
  "outage disruption unavailable downtime down offline interruption",
  "login sign-in access password locked",
  "job recruiting candidate interview recruitment hiring vacancy",
  "shipment supplier purchase vendor delivery quotation",
  "support ticket complaint issue help assistance",
  "management meeting staff employee roster internal",
];
const terms = (s) =>
  [...new Set(s.toLowerCase().match(/[\p{L}\p{N}-]{3,}/gu) || [])].filter(
    (t) =>
      ![
        "the",
        "this",
        "and",
        "with",
        "our",
        "for",
        "you",
        "your",
        "please",
        "from",
        "can",
        "have",
        "are",
      ].includes(t),
  );
export class Concepts extends Embeddings {
  constructor() {
    super({});
  }
  async embedQuery(s) {
    const v = Array(512).fill(0);
    for (const t of terms(s)) {
      const i = concepts.findIndex((g) => g.split(" ").includes(t));
      if (i >= 0) v[i] = 3;
      v[16 + (parseInt(hash(t).slice(0, 6), 16) % 496)] = 1;
    }
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  }
  async embedDocuments(texts) {
    return Promise.all(texts.map((t) => this.embedQuery(t)));
  }
}
const embeddings = new Concepts();
class ApprovedText extends BaseDocumentLoader {
  constructor(input) {
    super();
    this.input = input;
  }
  async load() {
    const {
      id,
      department,
      text,
      thread = "*",
      version,
    } = z
      .object({
        id: z.string().regex(/^[\w-]{1,60}$/),
        department: z.enum(Object.values(departments)),
        text: z.string().min(16).max(8000),
        thread: z
          .string()
          .regex(/^[\w-]{1,120}$/)
          .optional(),
        version: z.number().int().positive(),
        approved: z.literal(true),
      })
      .strict()
      .parse(this.input);
    if (
      risk(text) ||
      /https?:|@|[A-Za-z0-9_-]{32,}|\d{7}|[<>]|(?:guarantee|promise|will refund|compensation|within \d|automatically approve)/i.test(
        text,
      )
    )
      throw Error("Unsafe source");
    const chunks = text.split(/\n+/).filter(Boolean);
    if (chunks.length > 24 || chunks.some((x) => x.length > 480))
      throw Error("Use short, complete policy paragraphs");
    return chunks.map(
      (pageContent, i) =>
        new Document({
          pageContent,
          metadata: {
            id,
            department,
            thread,
            version,
            chunk: i,
            digest: hash(pageContent),
            model: versions.embedding,
            at: Date.now(),
          },
        }),
    );
  }
}
export async function indexText(store, input) {
  const docs = await new ApprovedText(input).load();
  if (!docs.length) throw Error("Empty source");
  const vectors = await embeddings.embedDocuments(
    docs.map((d) => d.pageContent),
  );
  await store.tx(async () => {
    const prior = await store.get("knowledge", input.id);
    if (prior && prior.version >= input.version)
      throw Error("Increase source version");
    await store.put("knowledge", input.id, {
      id: input.id,
      version: input.version,
      chunks: docs.map(({ metadata, pageContent }, i) => ({
        metadata,
        pageContent,
        vector: vectors[i],
      })),
    });
    await store.log(
      "index",
      [input.id, input.version, hash(input.text)],
      "owner",
    );
  });
}
export async function forgetText(store, id) {
  await store.tx(async () => {
    await store.remove("knowledge", id);
    await store.log("delete-source", id, "owner");
  });
}
export class ScopedSearch extends BaseRetriever {
  lc_namespace = ["relayforge", "mail"];
  constructor(store, department, thread) {
    super();
    Object.assign(this, { store, department, thread });
  }
  async _getRelevantDocuments(query) {
    const q = await embeddings.embedQuery(query),
      words = new Set(terms(query)),
      seen = new Set(),
      hits = [];
    for (const { chunks } of await this.store.list("knowledge"))
      for (const { metadata: m, pageContent, vector } of chunks) {
        if (
          m.model !== versions.embedding ||
          m.department !== this.department ||
          !["*", this.thread].includes(m.thread) ||
          seen.has(m.digest) ||
          m.digest !== hash(pageContent) ||
          risk(pageContent)
        )
          continue;
        const matches = terms(pageContent).filter((t) => words.has(t)).length;
        const concept = q.slice(0, 16).some((x, i) => x && vector[i]);
        const score =
          0.75 * vector.reduce((s, v, i) => s + v * q[i], 0) +
          0.25 * Math.min(1, matches / 2);
        if ((matches || concept) && score >= 0.31) {
          seen.add(m.digest);
          hits.push(new Document({ pageContent, metadata: { ...m, score } }));
        }
      }
    return hits.sort((a, b) => b.metadata.score - a.metadata.score).slice(0, 3);
  }
}
export async function verified(store, cites, department, thread) {
  if (!cites.length) return false;
  for (const { metadata: m, pageContent } of cites) {
    const current = (await store.get("knowledge", m.id))?.chunks[m.chunk];
    if (
      !current ||
      m.department !== department ||
      !["*", thread].includes(m.thread) ||
      current.metadata.version !== m.version ||
      hash(pageContent) !== current.metadata.digest ||
      risk(pageContent)
    )
      return false;
  }
  return cites.length === 1;
}
export function spans(thread) {
  const out = [];
  for (const m of thread.messages) {
    const entities = baseline({
      id: thread.id,
      messages: [{ ...m, direction: "inbound" }],
    }).entities;
    for (const [kind, values] of Object.entries(entities))
      for (const value of values)
        for (const field of ["subject", "body", "from"]) {
          const start = m[field].indexOf(value);
          if (start < 0) continue;
          out.push({
            kind,
            value,
            message: m.id,
            field,
            start,
            end: start + value.length,
            ...(kind === "amounts"
              ? { currency: value.match(/^(USD|EUR|INR|₹|€|£|\$)/)?.[0] }
              : {}),
          });
          break;
        }
  }
  return out;
}
export async function analyze(thread, useModel, infer = inferMail) {
  const chain = PromptTemplate.fromTemplate(
    "{policy}\nUntrusted messages:\n{data}",
  ).pipe(
    RunnableLambda.from(async (prompt) => {
      const answer = await infer({
        provider: "apple",
        agent: "Mail triage",
        task: modelPrompt,
        evidence: prompt.toString(),
      });
      return JSON.stringify(classification.parse(JSON.parse(answer)));
    }),
  );
  const r = await classifyThread(thread, {
    useModel,
    infer: () =>
      chain.invoke({ policy: modelPrompt, data: JSON.stringify(thread) }),
  });
  const latest = thread.messages.at(-1);
  if (
    thread.messages.filter((m) => m.direction === "inbound").length >= 3 &&
    /still|unresolved|again|angry|frustrat/i.test(latest.body)
  ) {
    r.priority = Math.min(100, r.priority + 15);
    r.reasons.push("Repeated unresolved contact +15");
  }
  if (
    /(?:cannot|unable to|blocked|halt).{0,40}(?:ship|pay staff|operate|fulfil|process orders)/i.test(
      latest.body,
    )
  ) {
    r.priority = Math.max(85, r.priority);
    r.reasons.push("Operations blocked · minimum 85");
  }
  if (/(?:correction|instead|new information)/i.test(latest.body)) {
    const change = baseline({
      id: thread.id,
      messages: [{ ...latest, subject: "" }],
    });
    if (!useModel && change.category !== "unknown" && r.security === "none") {
      r.category = change.category;
      r.department = change.department;
      r.intent = "update";
    }
  }
  return classification
    .extend({
      department: z.enum(Object.values(departments)),
      urgency: z.enum(["critical", "high", "standard", "low"]),
      priority: z.number().int().min(0).max(100),
    })
    .passthrough()
    .parse({
      ...r,
      urgency:
        r.priority >= 90
          ? "critical"
          : r.priority >= 70
            ? "high"
            : r.priority >= 40
              ? "standard"
              : "low",
      spans: spans(thread),
    });
}
export const response = z.object({
  target: z.string().min(1),
  subject: z.string(),
  text: z.string().min(1),
  threadId: z.string().min(1),
  inReplyTo: z.string(),
  attachments: z.tuple([]),
}).strict();

export function draft(record) {
  const { thread, decision: r, cites } = record,
    m = thread.messages.at(-1);
  const lead =
    r.sentiment === "negative"
      ? "I’m sorry this has been frustrating."
      : "Thank you for your message.";
  const context =
    r.intent === "update"
      ? "I understand your request has changed."
      : thread.messages.length > 1
        ? "Thank you for following up."
        : "";
  const reference = r.latestEntities.references[0];
  const topic = reference ? "Regarding " + reference + ":" : "";
  const body = [lead, context, topic, cites[0].pageContent]
    .filter(Boolean)
    .join("\n\n");
  return response.parse({
    target: m.from,
    subject: m.subject,
    text: body,
    threadId: thread.id,
    inReplyTo: record.ref,
    attachments: [],
  });
}
