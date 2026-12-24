// Local only. No target, credentials, load or database overrides.
import assert from "node:assert/strict";
import cp from "node:child_process";
import { promisify } from "node:util";
import { syncBuiltinESMExports } from "node:module";
import { DatabaseSync, StatementSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  existsSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import os from "node:os";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const now = () => performance.now();
const round = (x) => Math.round(x * 100) / 100;
const pct = (xs) =>
  [50, 95, 99].map((p) =>
    round(xs.toSorted((a, b) => a - b)[Math.ceil((xs.length * p) / 100) - 1]),
  );
const file = import.meta.url;
const target = process.argv[2] === "--soak" ? Number(process.argv[3]) : null;
if (target !== null) assert.ok([20, 24].includes(target), "Choose --soak 20 or --soak 24");

const longSoak = target !== null && process.argv[4] === "--five-minutes";

// Sample the actual service processes, separately from the load generator.
// No forced collections, heap snapshots or workflow data.
function observeMemory(role) {
  if (process.env.RF_SOAK !== "long") return;
  setInterval(() => {
    const { rss, heapUsed, external } = process.memoryUsage();
    const mib = n => round(n / 1048576);
    process.send({memory: {role, pid: process.pid, at: Date.now(),
      rss: mib(rss), heap: mib(heapUsed), external: mib(external)}});
  }, 2000).unref();
}

// Record timings only, never statement arguments, credentials or workflow content.
function observeLoop(role, emit) {
  let last = now();
  setInterval(() => {
    const gap = now() - last;
    last = now();
    if (gap > 150) emit({role, at: Date.now(), gap: round(gap)});
  }, 50).unref();
}

function observeStorage(emit) {
  // Batch numeric samples over IPC so even fast commits are represented.
  const long = process.env.RF_SOAK === "long";
  let commits = [], kind = "idle", settings;
  if (long) setInterval(() => {
    if (commits.length) {
      process.send({commits, settings});
      commits = [];
    }
  }, 1000).unref();
  for (const [proto, key] of [[DatabaseSync.prototype, "exec"],
      ...["get", "run", "all"].map(k => [StatementSync.prototype, k])]) {
    const original = proto[key];
    proto[key] = function (...args) {
      if (long && key === "run") {
        const sql = this.sourceSQL;
        if (sql.startsWith("INSERT INTO leases")) kind = "claim";
        else if (sql.startsWith("DELETE FROM leases")) kind = "complete";
        else if (sql.startsWith("INSERT INTO dag_runs") && kind === "idle") kind = "advance";
        else if (sql.startsWith("INSERT INTO deliveries")) kind = "admit";
        else if (kind === "idle") kind = "other";
      }
      const t = now();
      try {
        return original.apply(this, args);
      } finally {
        const ms = now() - t;
        if (long && key === "exec" && args[0] === "COMMIT") {
          const at = Date.now();
          // A concurrent main-file modification is a checkpoint clue, not proof.
          const modified = ms >= 10 && statSync(process.env.RELAY_DB).mtimeMs >= at - ms - 1;
          commits.push([at, Math.round(ms * 1000), kind, modified]);
          kind = "idle";
          if (!settings) settings = Object.fromEntries(["synchronous", "journal_mode", "wal_autocheckpoint","page_size"]
            .map(k => [k, Object.values(this.prepare("PRAGMA " + k).get())[0]]));
        }
        if (key === "exec" && args[0] === "ROLLBACK") kind = "idle";
        if (ms > 50) {
          const op = key === "exec" && args[0] === "COMMIT" ? "commit" : key;
          emit({role: "sqlite", at: Date.now(), op, ms: round(ms)});
        }
      }
    };
  }
}

// Inject faults only inside the disposable coordinator's own forked workers.
if (process.env.RF_CAPACITY_WORKER === "1") {
  assert.equal(process.env.RELAY_ISOLATED_TEST, "1");
  if (process.env.RF_SOAK) observeLoop("worker", diagnostic => process.send({diagnostic}));
  observeMemory("worker");
  const request = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    assert.equal(
      new URL(url).origin,
      "http://127.0.0.1:" + process.env.RELAY_PORT,
    );
    if (url.endsWith("/complete")) {
      const crash = join(process.env.HOME, "crash");
      if (existsSync(crash)) {
        unlinkSync(crash);
        process.exit(42);
      }
      if (existsSync(join(process.env.HOME, "slow"))) await sleep(400);
    }
    return request(url, opts);
  };
} else if (process.argv[2] === "--coordinator" && process.send) {
  assert.equal(process.env.RELAY_ISOLATED_TEST, "1");
  if (process.env.RF_SOAK) {
    const emit = diagnostic => process.send({diagnostic});
    observeLoop("coordinator", emit);
    observeStorage(emit);
  }
  observeMemory("coordinator");
  const fork = cp.fork;
  cp.fork = (mod, args, options) => {
    const child = fork(mod, args, {
      ...options,
      env: { ...options.env, RF_CAPACITY_WORKER: "1", RF_SOAK: process.env.RF_SOAK },
      execArgv: ["--import", file],
    });
    if (process.env.RF_SOAK) child.on("message", m => {
      if (m?.diagnostic) process.send({diagnostic: m.diagnostic});
      if (m?.memory) process.send({memory:m.memory});
    });
    process.send({ start: child.pid });
    child.on("exit", (code) => process.send({ exit: child.pid, code }));
    return child;
  };
  syncBuiltinESMExports();
  process.on("disconnect", () => process.exit(1));
  await import("../src/server.mjs");
} else await main();

async function main() {
  assert.equal(process.platform, "darwin", "Mac resource guards required");
  const dir = mkdtempSync(join(os.tmpdir(), "rf-capacity-"));
  const path = join(dir, "synthetic.sqlite"),
    token = randomUUID(),
    metrics = randomUUID();
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    PORT: "0",
    RELAY_DB: path,
    RF_SOAK: longSoak ? "long" : target ? "1" : "",
    RELAY_WORKERS: "2",
    RELAY_MAX_ACTIVE: "16",
    RELAY_TEST_PROVIDER: "1",
    RELAY_ISOLATED_TEST: "1",
    RELAY_CANARY_TOKEN: token,
    RELAY_METRICS_TOKEN: metrics,
  };
  const server = cp.fork(new URL(file), ["--coordinator"], {
    env,
    silent: true,
    execArgv: ["--max-old-space-size=256"],
  });
  const workers = new Set(),
    begin = now();
  let db,
    base,
    stop,
    crashAt,
    respawn,
    requests = 0,
    lastMemory = 0,
    busySamples = 0;
  server.stderr.on("data", (b) => {
    if (!String(b).includes("Coordinator tick failed")) process.stderr.write(b);
    else busySamples++;
  });
  const commitLog = [];
  const diagnostics = [], memory = [], recentRequests = [], windows = [];
  function record(event) {
    if (diagnostics.length < 500) diagnostics.push(event);
  }
  if (target) observeLoop("driver", record);
  server.on("message", (m) => {
    if (m.commits) {
      commitLog.push(...m.commits);
      report.sqliteSettings = m.settings;
    }
    if (m.diagnostic) record(m.diagnostic);
    if (m.memory) memory.push(m.memory);
    if (m.start) {
      workers.add(m.start);
      if (crashAt && !respawn) respawn = now();
    }
    if (m.exit) {
      workers.delete(m.exit);
      if (m.code === 42 && !crashAt) crashAt = now();
      else stop = "unexpected worker exit";
    }
  });
  const interrupt = () => {
    stop = "interrupted";
  };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  const exec = promisify(cp.execFile);
  const command = async (cmd, ...args) => {
    const t = now();
    const { stdout } = await exec(cmd, args, { encoding: "utf8", timeout: 2000 });
    if (target && now() - t > 50) record({role: cmd, at: Date.now(), ms: round(now() - t)});
    return stdout.trim();
  };
  const report = {
    date: new Date().toISOString(),
    node: process.version,
    sqlite: process.versions.sqlite,
    os: os.version(),
    cpu: os.cpus()[0].model,
    cores: os.cpus().length,
    ram: os.totalmem(),
    load: os.loadavg(),
    phases: [],
  };
  let memoryProbe;
  async function checkMemory() {
    lastMemory = now();
    const value = await command("/usr/bin/memory_pressure", "-Q");
    const free = Number(value.match(/(\d+)%/)[1]);
    report.minFreePct = Math.min(report.minFreePct ?? 100, free);
    assert.ok(free >= 10, "low system memory");
  }
  function stopOnProbeError(error) {
    stop = "resource check failed: " + error.message;
  }
  function guard() {
    if (
      stop ||
      server.exitCode !== null ||
      server.signalCode ||
      now() - begin > (longSoak ? 375000 : 260000) ||
      requests >= (longSoak ? 93 + target * 300 + 1 : 1600)
    )
      throw Error(stop || "budget exceeded or server stopped");
    if (!memoryProbe && now() - lastMemory > 2000) {
      memoryProbe = checkMemory().catch(stopOnProbeError).finally(() => { memoryProbe = undefined; });
    }
  }
  async function sample() {
    guard();
    const rows = (await command(
      "/bin/ps",
      "-o",
      "rss=,time=",
      "-p",
      [server.pid, ...workers].join(","),
    )).split("\n");
    let rss = 0,
      cpu = 0;
    for (const row of rows) {
      const [kb, time] = row.trim().split(/\s+/);
      rss += Number(kb) / 1024;
      cpu += time.split(":").reduce((v, n) => v * 60 + Number(n), 0);
    }
    assert.ok(rss < 700, "RSS guard");
    return { rss, cpu };
  }
  async function request(route, key, body) {
    guard();
    if (longSoak) {
      const at = now();
      while (recentRequests.length && recentRequests[0] <= at - 60000) recentRequests.shift();
      assert.ok(recentRequests.length < 1600, "rolling request guard");
      recentRequests.push(at);
    }
    requests++;
    const t = now();
    const res = await fetch(base + route, {
      method: key || body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + (route === "/metrics" ? metrics : token),
        "Content-Type": "application/json",
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(7000),
      redirect: "error",
    });
    const data = route === "/metrics" ? await res.text() : await res.json();
    return {
      status: res.status,
      ms: round(now() - t),
      retry: res.headers.get("retry-after"),
      data,
    };
  }
  const admit = (key) => request("/api/canary", key);
  const state = (id) =>
    JSON.parse(
      db.prepare("SELECT state FROM dag_runs WHERE id=?").get(id).state,
    );
  async function until(check, limit = 6000, interval = 30) {
    const t = now();
    while (!(await check())) {
      guard();
      assert.ok(now() - t < limit, "recovery deadline");
      await sleep(interval);
    }
  }
  async function stage(name, width, waves, period) {
    const start = await sample(),
      t = now(),
      lat = [],
      end = [],
      toQueue = [],
      toClaim = [],
      toComplete = [],
      toMerge = [],
      pending = new Map();
    const carry = [];
    let rejected = 0,
      hints = 0,
      peak = 0,
      queue = 0,
      rss = start.rss,
      high = 0,
      last = t,
      prev = start.cpu;
    // Keep at most one bounded probe in flight. A slow ps must not block
    // the HTTP driver, change measured latencies or trigger catch-up traffic.
    let sampling;
    function observe() {
      guard();
      if (!sampling && now() - last > 450) {
        sampling = sample().then(s => {
          const at = now();
          high = ((s.cpu - prev) * 1000) / (at - last) > 2.5 ? high + 1 : 0;
          assert.ok(high < 3, "CPU guard");
          rss = Math.max(s.rss, rss);
          last = at;
          prev = s.cpu;
        }).catch(stopOnProbeError).finally(() => { sampling = undefined; });
      }
      let waiting = 0;
      for (const [id, submitted] of pending) {
        const r = state(id);
        assert.notEqual(r.status, "failed");
        if (r.status === "waiting_worker") waiting++;
        if (r.status === "succeeded") {
          end.push(now() - submitted);
          const events = r.events.filter((e) => e.node === "check2");
          assert.deepEqual(events.map((e) => e.kind), ["queued", "claimed", "succeeded"]);
          const [queued, claimed, done] = events;
          const merged = r.events.find((e) => e.node === "check3" && e.kind === "succeeded");
          toQueue.push(queued.at - r.created);
          toClaim.push(claimed.at - queued.at);
          toComplete.push(done.at - claimed.at);
          toMerge.push(merged.at - done.at);
          if (target && end.at(-1) > 500) record({
            role: "workflow", at: Date.now(), ms: round(end.at(-1)),
            created: r.created, queued: queued.at, claimed: claimed.at,
            completed: done.at, merged: merged.at,
          });
          pending.delete(id);
        }
      }
      peak = Math.max(peak, pending.size);
      queue = Math.max(queue, waiting);
      return !pending.size;
    }
    const startWall = Date.now();
    let next = t, windowStart = t, lastDone = 0, lastResponse = 0;
    const extended = longSoak && name === "soak";
    function checkpoint() {
      const completed = end.slice(lastDone);
      const window = {
        seconds: round((now() - t) / 1000), sent: lat.length - lastResponse, done: completed.length,
        pending: pending.size, p95: completed.length ? pct(completed)[1] : null,
        maxMs: completed.length ? round(Math.max(...completed)) : null,
        dbMiB: round(statSync(path).size / 1048576),
        walMiB: round((statSync(path + "-wal", {throwIfNoEntry:false})?.size ?? 0) / 1048576),
      };
      windows.push(window);
      console.error(JSON.stringify(window));
      lastDone = end.length;
      lastResponse = lat.length;
      windowStart = now();
    }
    for (let i = 0; i < waves; i++) {
      while (now() < next) {
        observe();
        await sleep(Math.max(1, Math.min(35, next - now())));
      }
      observe();
      if (extended) {
        assert.ok(now() - windowStart < 260000, "window deadline");
        if (i && i % 240 === 0) checkpoint();
      }
      if (extended) carry.push(pending.size);
      next = now() + period;
      await Promise.all(
        Array.from({ length: width }, async () => {
          const submitted = now(),
            r = await admit(randomUUID());
          lat.push(r.ms);
          if (target && r.ms > 150) record({role:"http", at:Date.now(), ms:r.ms});
          if (r.status === 429) {
            rejected++;
            if (Number(r.retry) > 0) hints++;
            return;
          }
          assert.equal(r.status, 201, JSON.stringify(r));
          pending.set(r.data.id, submitted);
        }),
      );
      observe();
      if (rejected) break;
    }
    const offeredMs = now() - t;
    await until(observe, 8000);
    if (extended) {
      if (!rejected && now() - t < 300000) await sleep(300000 - (now() - t));
      checkpoint();
    }
    const ms = now() - t;
    await sampling;
    await memoryProbe;
    const finish = await sample();
    guard();
    assert.equal(end.length + rejected, lat.length);
    const row = {
      name,
      width,
      waves: lat.length / width,
      period,
      offeredMs: round(offeredMs),
      ms: round(ms),
      n: lat.length,
      unexpectedErrors: 0, // An unexpected status or timeout aborts the trial.
      timeouts: 0,
      rejected,
      hints,
      completed: end.length,
      perSec: round((end.length * 1000) / ms),
      http: pct(lat),
      e2e: pct(end),
      ...(target ? { startWall, maxHttp: Math.max(...lat), maxE2e: round(Math.max(...end)),
        maxClaim: Math.max(...toClaim), maxQueue: Math.max(...toQueue), maxMerge: Math.max(...toMerge),
        overOneSecond: end.filter(ms => ms > 1000).length } : {}),
      toQueue: pct(toQueue),
      toClaim: pct(toClaim),
      toComplete: pct(toComplete),
      toMerge: pct(toMerge),
      ...(extended ? {wavesWithBacklog: carry.filter(x => x > 0).length, maxCarry: Math.max(...carry),
        activeSlotSeconds: round(end.reduce((a,b) => a+b,0)/1000)} : {}),
      peak,
      queue,
      cpuPct: round(((finish.cpu - start.cpu) * 1e5) / ms),
      rssMiB: round(Math.max(finish.rss, rss)),
    };
    report.phases.push(row);
    console.error(JSON.stringify(row));
    return !rejected;
  }
  try {
    await checkMemory();
    guard();
    const [line] = await once(server.stdout, "data", {
      signal: AbortSignal.timeout(10000),
    });
    base = String(line)
      .trim()
      .match(/^RelayForge Studio: (http:\/\/127\.0\.0\.1:\d+)$/)[1];
    server.stdout.resume();
    db = new DatabaseSync(path);
    await until(
      () => db.prepare("SELECT count(*) n FROM worker_presence").get().n === 2,
    );
    assert.equal((await request("/readyz")).status, 200);
    await stage("normal", 1, 6, 500);
    for (const width of [1, 2, 4]) {
      assert.ok(await stage("ramp", width, 12, 250), "early saturation");
    }
    if (target) {
      report.target = target;
      report.finished = await stage("soak", target / 4, longSoak ? 1200 : 240, 250);
      if (longSoak) {
        report.windows = windows;
        report.drainAt = Date.now();
        for (let i = 0; i < 12; i++) {
          await sleep(1000);
          await sample();
        }
        report.memory = memory;
        const start = report.phases.at(-1).startWall;
        const logs = commitLog.filter(([at]) => at >= start && at <= report.drainAt);
        report.commits = {};
        for (const key of new Set(["all", "writes", ...logs.map(c => c[2])])) {
          const group = logs.filter(c => key === "all" || (key === "writes" ? c[2] !== "idle" : c[2] === key));
          const times = group.map(c => c[1]/1000);
          if (!times.length) continue;
          report.commits[key] = {count: times.length, ms: pct(times), totalMs: round(times.reduce((a,b)=>a+b,0)),
            maxMs: Math.max(...times), over10: times.filter(x=>x>=10).length,
            over50: times.filter(x=>x>=50).length, mainFileChanged: group.filter(c=>c[3]).length};
        }
        report.slowestCommits = logs.toSorted((a,b)=>b[1]-a[1]).slice(0,20);
      }
      report.diagnostics = diagnostics;
      report.tickErrors = busySamples;
      report.metrics = (await request("/metrics")).data.split("\n")
        .filter(l => /^relayforge_(capacity_rejections|sqlite_busy|sqlite_background|sqlite_checkpoint)/.test(l));
      assert.equal((await request("/readyz")).status, 200);
      report.requests = requests;
      report.durationMs = round(now() - begin);
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    for (const width of [4, 5, 6]) {
      if (!(await stage("sustain", width, 80, 250))) break;
    }
    await stage("burst", 12, 1, 0);
    writeFileSync(join(dir, "slow"), "1");
    await stage("slow", 2, 10, 250);
    unlinkSync(join(dir, "slow"));
    // Fill the active budget with paused approvals. No live provider graph.
    const manual = (key) =>
      request("/api/dag/run", key, { priority: "urgent", timeout: false });
    const key = randomUUID(),
      first = await manual(key);
    assert.equal(first.status, 201);
    const id = first.data.id;
    for (let i = 0; i < 15; i++)
      assert.equal((await manual(randomUUID())).status, 201);
    const full = await manual(randomUUID());
    assert.equal(full.status, 429);
    const replay = await manual(key);
    assert.equal(replay.status, 200);
    assert.equal(replay.data.id, id);
    await until(() => state(id).status === "waiting_approval");
    assert.deepEqual(state(id).effects, []);
    const decide = () =>
      request("/api/dag/run/" + id + "/decide", null, { approve: true });
    assert.deepEqual(
      (await Promise.all([decide(), decide()])).map((x) => x.status).sort(),
      [200, 400],
    );
    await until(() => state(id).status === "succeeded");
    assert.deepEqual(state(id).effects, [id + ":result"]);
    const freed = await manual(randomUUID());
    assert.equal(freed.status, 201);
    report.full = {
      status: full.status,
      retry: full.retry,
      duplicate: replay.status,
      readmitted: freed.status,
    };
    // Release the other synthetic approvals by declining them.
    await until(() => state(freed.data.id).status === "waiting_approval");
    for (const row of db
      .prepare(
        "SELECT id FROM dag_runs WHERE json_extract(state,'$.status')='waiting_approval'",
      )
      .all())
      assert.equal(
        (
          await request("/api/dag/run/" + row.id + "/decide", null, {
            approve: false,
          })
        ).status,
        200,
      );
    report.locks = [];
    for (const hold of [80, 800, 800, 5300]) {
      const event = randomUUID();
      db.exec("BEGIN IMMEDIATE");
      const t = now();
      const write = admit(event),
        live = sleep(20).then(() => request("/livez"));
      const results = Promise.all([write, live]);
      results.catch(() => {});
      await sleep(hold);
      db.exec("ROLLBACK");
      const released = now();
      const [r, l] = await results;
      assert.ok([201, 503].includes(r.status));
      assert.equal(l.status, 200);
      const retry = await admit(event);
      assert.equal(retry.status, r.status === 201 ? 200 : 201);
      const recovery = now() - released;
      await until(() => state(retry.data.id).status === "succeeded");
      report.locks.push({
        hold,
        actual: round(released - t),
        write: r.ms,
        status: r.status,
        retry: r.retry,
        live: l.ms,
        recovery: round(recovery),
        drain: round(now() - released),
      });
    }
    report.tickErrors = busySamples;
    console.error(JSON.stringify({ locks: report.locks, full: report.full }));
    writeFileSync(join(dir, "crash"), "1");
    const crashed = await admit(randomUUID());
    assert.equal(crashed.status, 201);
    const run = () => state(crashed.data.id);
    await until(() => crashAt);
    const checkpoint = run();
    // A surviving worker can finish before the supervisor forks a replacement.
    // Time those independently, including when the first poll sees a completed job.
    let lastSample = crashAt;
    await until(async () => {
      if (now() - lastSample >= 500) {
        await sample();
        lastSample = now();
      }
      return run().status === "succeeded";
    }, 130000, 25);
    const recovered = now() - crashAt;
    await until(() => respawn);
    const final = run();
    assert.deepEqual(final.steps.check1, checkpoint.steps.check1);
    const claims = final.events.filter((e) => e.kind === "claimed");
    assert.deepEqual(claims.map((e) => e.attempt), [1, 2]);
    for (const node of final.graph.nodes) {
      assert.equal(final.events.filter((e) => e.node === node.id && e.kind === "succeeded").length, 1);
    }
    assert.deepEqual(final.effects, []);
    report.crash = {
      respawn: round(respawn - crashAt),
      recovered: round(recovered),
      claims: claims.length,
      exitEvents: final.events.filter((e) => e.kind === "worker_exit").length,
    };
    report.metrics = (await request("/metrics")).data
      .split("\n")
      .filter((l) => /^relayforge_(capacity_rejections|sqlite_busy|sqlite_background|sqlite_checkpoint)/.test(l));
    assert.equal((await request("/readyz")).status, 200);
    report.requests = requests;
    report.durationMs = round(now() - begin);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    db?.close();
    if (server.exitCode === null && !server.signalCode) {
      server.kill();
      const timer = setTimeout(() => server.kill("SIGKILL"), 4000);
      await once(server, "exit");
      clearTimeout(timer);
    }
    rmSync(dir, { recursive: true, force: true });
  }
}
