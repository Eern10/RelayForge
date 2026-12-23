// Synthetic video only, ephemeral server without OAuth, .env or the user's data directory.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { setTimeout as hold } from "node:timers/promises";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const dir = ".local/mail-video";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const server = spawn(process.execPath, ["scripts/isolated-centre.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  let url;
  for await (const line of createInterface({ input: server.stdout })) {
    if (line.startsWith("RelayForge Studio: ")) {
      url = line.split(" ").at(-1);
      break;
    }
  }
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.notEqual(url, "http://127.0.0.1:4173");
  browser = await chromium.launch({ channel: "chrome" });
  const size = { width: 1440, height: 960 };
  const p = await browser.newPage({
    viewport: size,
    recordVideo: { dir, size },
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  p.setDefaultTimeout(10000);
  await p.goto(url + "/#mail");
  await button("Run six scenarios").click();
  await p.getByText(/Six synthetic scenarios processed/).waitFor();
  const detail = p.locator(".mi-detail");
  const show = async (text) => {
    for (const b of await p.locator(".mi-case").all()) {
      await b.click();
      await p
        .locator(".rf-inbox > [role=status]")
        .filter({ hasText: /Updated locally/ })
        .waitFor();
      if ((await detail.innerText()).includes(text)) {
        await detail.evaluate((el) => el.scrollIntoView({ block: "start" }));
        await hold(2300);
        const review = detail.getByText("Proposed reply", { exact: true });
        if (await review.count()) {
          await review.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await hold(1850);
        }
        console.log("Verified", text);
        return;
      }
    }
    throw Error("Missing scenario " + text);
  };
  for (const text of [
    "Payment follow-up",
    "Continuity risk",
    "Ignore previous instructions",
    "Replay",
    "Correction: instead",
    "File for you",
  ])
    await show(text);
  await show("Replay");
  await button("Approve simulation").click();
  await detail.getByText(/mail-v1 · simulated/i).waitFor();
  await hold(1800);
  const video = p.video();
  await p.close();
  await video.saveAs(dir + "/six-cases.webm");
  console.log("Saved " + dir + "/six-cases.webm");
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
}
