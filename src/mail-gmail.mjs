import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
export const hash = (x) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const labels = [
  "Review",
  "Urgent",
  "Routed",
  "Quarantine",
  "Resolved",
].map((x) => "RelayForge/" + x);
const safe = (x) => {
  if (typeof x !== "string" || !/^[\w-]{1,180}$/.test(x))
    throw Error("Invalid provider identifier");
  return x;
};
export function gmail(
  token,
  request = fetch,
  sleep = delay,
  onRetry = () => {},
) {
  return async (path, query = {}, write) => {
    const url = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/" + path,
    );
    if (
      url.origin !== "https://gmail.googleapis.com" ||
      !url.pathname.startsWith("/gmail/v1/users/me/")
    )
      throw Error("Bad path");
    for (const [key, v] of Object.entries(query))
      if (v) url.searchParams.set(key, v);
    for (let attempt = 0; ; attempt++) {
      let code = 0;
      try {
        const r = await request(url, {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          ...(write ? { method: "POST", body: JSON.stringify(write) } : {}),
        });
        code = r.status;
        if (r.ok) {
          let size = 0;
          const chunks = [];
          for await (const b of r.body) {
            if ((size += b.length) > 3000000) throw Error();
            chunks.push(b);
          }
          return JSON.parse(Buffer.concat(chunks).toString());
        }
        // Release unsuccessful HTTP responses before retrying or returning.
        // Never consume an unbounded provider error body.
        await r.body?.cancel();
      } catch {}
      if (write || attempt >= 2 || (code > 0 && code !== 429 && code < 500))
        throw Object.assign(Error("Gmail request failed"), { status: code });
      await onRetry(attempt + 1, code);
      await sleep(400 * 2 ** attempt + Math.floor(Math.random() * 200));
    }
  };
}
export async function inspectFile(part, download) {
  const { filename: name, mimeType: mime, body } = part,
    size = body?.size;
  const result = { mime: String(mime).slice(0, 80), size, risk: true };
  const ext = {
    "image/png": /\.png$/i,
    "image/jpeg": /\.jpe?g$/i,
    "application/pdf": /\.pdf$/i,
  };
  if (
    !Number.isSafeInteger(size) ||
    size < 12 ||
    size > 524288 ||
    !/^[\w -]{1,90}\.[A-Za-z]+$/.test(name) ||
    !Object.hasOwn(ext, mime) ||
    !ext[mime].test(name)
  )
    return result;
  const data = body.data ?? (await download(safe(body.attachmentId))).data;
  if (
    typeof data !== "string" ||
    data.length > 710000 ||
    !/^[\w=-]+$/.test(data)
  )
    return result;
  const b = Buffer.from(data, "base64url");
  if (b.length !== size) return result;
  return new Promise((resolve) => {
    const file = fileURLToPath(new URL("./mail-file.mjs", import.meta.url));
    const p = execFile(
      process.execPath,
      [
        "--permission",
        "--allow-fs-read=" + file,
        "--max-old-space-size=32",
        file,
        mime,
      ],
      { env: {}, timeout: 2500, maxBuffer: 1024 },
      (e, out) => {
        try {
          resolve(e ? result : { ...result, ...JSON.parse(out) });
        } catch {
          resolve(result);
        }
      },
    );
    p.stdin.on("error", () => {});
    p.stdin.end(b);
  });
}
export async function parseThread(thread, api) {
  if (!thread.messages?.length || thread.messages.length > 20)
    throw Error("Context outside pilot");
  const messages = [],
    files = [];
  let risk = false;
  for (const m of thread.messages) {
    safe(m.id);
    if (m.threadId !== thread.id) throw Error("Invalid conversation");
    const headers = (k) =>
      m.payload.headers
        .filter((h) => h.name.toLowerCase() === k)
        .map((h) => h.value);
    const get = (k) => headers(k)[0] || "";
    const from = get("from"),
      sender = from.match(/<([^<>]+)>$/)?.[1] || from;
    const outbound = m.labelIds?.includes("SENT");
    if (
      !outbound &&
      (headers("from").length !== 1 ||
        !/^([^\s<>@,]+)@[\w.-]+\.[a-z]+$/i.test(sender) ||
        (get("reply-to") && get("reply-to") !== from) ||
        /dmarc=(fail|permerror)|spf=fail/i.test(
          headers("authentication-results").join(" "),
        ))
    )
      risk = true;
    const texts = [];
    let count = 0;
    async function walk(p) {
      if (++count > 40) throw Error("Too many MIME parts");
      if (
        p.filename ||
        p.body?.attachmentId ||
        (!p.mimeType.startsWith("text/") &&
          !p.mimeType.startsWith("multipart/"))
      ) {
        if (files.length >= 4) throw Error("Attachment budget exceeded");
        files.push({
          ...(await inspectFile(p, (id) =>
            api("messages/" + m.id + "/attachments/" + id),
          )),
          message: m.id,
        });
        return;
      }
      if (p.mimeType === "text/plain" && p.body.data)
        texts.push(
          new TextDecoder("utf8", { fatal: true }).decode(
            Buffer.from(p.body.data, "base64url"),
          ),
        );
      for (const child of p.parts || []) await walk(child);
    }
    await walk(m.payload);
    if (!texts.length) risk = true;
    messages.push({
      id: m.id,
      at: Number(m.internalDate),
      direction: outbound ? "outbound" : "inbound",
      from: sender,
      body: texts.join("\n"),
      subject: get("subject"),
      ref: get("message-id"),
    });
  }
  messages.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  return {
    id: safe(thread.id),
    messages,
    files,
    risk: risk || files.some((f) => f.risk),
  };
}
// Advance the page cursor only after every affected thread is durably admitted.
export async function pollPage(api, cursor, admit, label) {
  if (!/^Label_\d+$/.test(label))
    throw Error("Dedicated Gmail label ID required");
  const initial = !cursor.history;
  const anchor =
    cursor.anchor || (initial ? (await api("profile")).historyId : null);
  let page;
  try {
    page = initial
      ? await api("messages", {
          labelIds: label,
          maxResults: 5,
          pageToken: cursor.page,
        })
      : await api("history", {
          labelId: label,
          startHistoryId: cursor.history,
          maxResults: 5,
          pageToken: cursor.page,
        });
  } catch (e) {
    if (!initial && e.status === 404) return { reset: true };
    throw e;
  }
  const refs = initial
    ? page.messages || []
    : (page.history || []).flatMap((h) =>
        [...(h.messagesAdded || []), ...(h.labelsAdded || [])].map(
          (e) => e.message,
        ),
      );
  const ids = [...new Set(refs.map((m) => safe(m.threadId)))];
  if (ids.length > 10) throw Error("History burst requires review");
  for (const id of ids) {
    const data = await api("threads/" + id, { format: "full" });
    if (
      data.id !== id ||
      !data.messages?.some((m) => m.labelIds?.includes(label))
    )
      continue;
    await admit(await parseThread(data, api));
  }
  const next = page.nextPageToken
    ? { ...cursor, anchor, page: page.nextPageToken }
    : { history: initial ? anchor : page.historyId };
  if (!next.page && !/^\d+$/.test(next.history)) throw Error("Missing cursor");
  return next;
}
export async function applyStatus(api, message, label, confirmed) {
  if (!confirmed || !labels.includes(label))
    throw Error("Explicit approval required");
  const target = (await api("labels")).labels.find(
    (l) => l.name === label && l.type === "user",
  );
  if (!target) throw Error("Create the exact user label first");
  return api(
    "messages/" + safe(message) + "/modify",
    {},
    { addLabelIds: [safe(target.id)] },
  );
}
