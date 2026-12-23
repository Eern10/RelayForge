// Disposable stdin-only inspector. No rendering, decompression, URL fetching or attachment persistence.
import { createHash } from "node:crypto";
const input = [];
for await (const b of process.stdin) input.push(b);
const bytes = Buffer.concat(input),
  mime = process.argv[2],
  text = bytes.toString("latin1");
const ok =
  mime === "image/png"
    ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      text.endsWith("IEND\xaeB\x60\x82")
    : mime === "image/jpeg"
      ? bytes.subarray(0, 3).toString("hex") === "ffd8ff" &&
        bytes.subarray(-2).toString("hex") === "ffd9"
      : mime === "application/pdf" &&
        text.startsWith("%PDF-") &&
        text.trimEnd().endsWith("%%EOF");
const risk =
  !ok ||
  /\/(?:JS|JavaScript|Launch|OpenAction|EmbeddedFile|URI|RichMedia|AA)\b|<script|ignore.{0,60}instructions|system prompt|PK\x03\x04|send.{0,48}customer|https?:\/\//i.test(
    text,
  );
console.log(
  JSON.stringify({
    risk,
    digest: createHash("sha256").update(bytes).digest("hex"),
  }),
);
