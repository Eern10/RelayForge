import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
} from "node:crypto";
import { serialize, deserialize } from "node:v8";
import { BaseCheckpointSaver } from "@langchain/langgraph-checkpoint";
import { audit } from "./governance.mjs";
import { hash } from "./mail-gmail.mjs";
export async function initMail(db) {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS mail_items(scope TEXT,kind TEXT,item TEXT,stamp BIGINT,value TEXT NOT NULL,PRIMARY KEY(scope,kind,item));CREATE INDEX IF NOT EXISTS mail_queue ON mail_items(scope,kind,stamp);CREATE TABLE IF NOT EXISTS mail_chain(scope TEXT,seq BIGINT,stamp BIGINT,actor TEXT,action TEXT,ref TEXT,proof TEXT,PRIMARY KEY(scope,seq))",
  );
}
export function journal({ db, tx, workspace, account, key }) {
  if (!/^[a-f0-9]{64}$/i.test(key || "") || !workspace || !account)
    throw Error("Private mail configuration required");
  const scope = hash([workspace, account]),
    secret = createHmac("sha256", Buffer.from(key, "hex"))
      .update("mail-v1:" + scope)
      .digest();
  function seal(k, id, value) {
    const iv = randomBytes(12),
      c = createCipheriv("aes-256-gcm", secret, iv);
    c.setAAD(serialize([scope, k, id]));
    return Buffer.concat([
      iv,
      c.update(serialize(value)),
      c.final(),
      c.getAuthTag(),
    ]).toString("base64");
  }
  function open(k, id, encoded) {
    const b = Buffer.from(encoded, "base64"),
      c = createDecipheriv("aes-256-gcm", secret, b.subarray(0, 12));
    c.setAAD(serialize([scope, k, id]));
    c.setAuthTag(b.subarray(-16));
    return deserialize(
      Buffer.concat([c.update(b.subarray(12, -16)), c.final()]),
    );
  }
  const get = async (k, id) => {
    const row = await db
      .prepare(
        "SELECT value FROM mail_items WHERE scope=? AND kind=? AND item=?",
      )
      .get(scope, k, id);
    return row && open(k, id, row.value);
  };
  const put = async (k, id, value, stamp = Date.now()) =>
    db
      .prepare(
        "INSERT INTO mail_items VALUES(?,?,?,?,?) ON CONFLICT(scope,kind,item) DO UPDATE SET stamp=excluded.stamp,value=excluded.value",
      )
      .run(scope, k, id, stamp, seal(k, id, value));
  const list = async (k, limit = 2000) =>
    (
      await db
        .prepare(
          "SELECT item,value FROM mail_items WHERE scope=? AND kind=? ORDER BY stamp DESC LIMIT ?",
        )
        .all(scope, k, limit)
    ).map((r) => open(k, r.item, r.value));
  const remove = (k, id) =>
    db
      .prepare("DELETE FROM mail_items WHERE scope=? AND kind=? AND item=?")
      .run(scope, k, id);
  const proof = (prev, seq, at, actor, event, ref) =>
    createHmac("sha256", secret)
      .update(JSON.stringify([prev, seq, at, actor, event, ref]))
      .digest("hex");
  async function log(event, id, actor = "system") {
    const last = await db
      .prepare(
        "SELECT seq,proof FROM mail_chain WHERE scope=? ORDER BY seq DESC LIMIT 1",
      )
      .get(scope);
    const seq = Number(last?.seq || 0) + 1,
      stamp = Date.now(),
      ref = hash(id);
    await db
      .prepare("INSERT INTO mail_chain VALUES(?,?,?,?,?,?,?)")
      .run(
        scope,
        seq,
        stamp,
        actor,
        event,
        ref,
        proof(last?.proof || "", seq, stamp, actor, event, ref),
      );
    await audit(db, actor, "mail." + event, ref);
  }
  async function verify() {
    let prev = "",
      i = 0;
    for (const r of await db
      .prepare("SELECT * FROM mail_chain WHERE scope=? ORDER BY seq")
      .all(scope)) {
      if (
        Number(r.seq) !== ++i ||
        r.proof !== proof(prev, i, Number(r.stamp), r.actor, r.action, r.ref)
      )
        return false;
      prev = r.proof;
    }
    return { events: i, head: prev };
  }
  return { db, tx, scope, put, get, list, remove, log, verify };
}
// One active linear checkpoint per decision. No forks or time travel. Pending writes survive process restarts.
export class MailSaver extends BaseCheckpointSaver {
  constructor(store) {
    super();
    this.store = store;
  }
  async getTuple(c) {
    const { thread_id: id, checkpoint_id: cp } = c.configurable;
    const t = await this.store.get("checkpoint", id);
    if (t && (!cp || t.checkpoint.id === cp)) return t;
  }
  async *list(c) {
    const t = await this.getTuple(c);
    if (t) yield t;
  }
  async put(c, checkpoint, metadata) {
    const id = c.configurable.thread_id,
      config = {
        configurable: {
          thread_id: id,
          checkpoint_ns: "",
          checkpoint_id: checkpoint.id,
        },
      };
    await this.store.tx(() =>
      this.store.put("checkpoint", id, {
        config,
        checkpoint,
        metadata,
        pendingWrites: [],
      }),
    );
    return config;
  }
  async putWrites(c, writes, task) {
    await this.store.tx(async () => {
      const t = await this.getTuple(c);
      if (!t) return;
      for (const [channel, value] of writes) {
        t.pendingWrites = t.pendingWrites.filter(
          ([k, n]) => k !== task || channel !== n,
        );
        t.pendingWrites.push([task, channel, value]);
      }
      await this.store.put("checkpoint", c.configurable.thread_id, t);
    });
  }
}
