# RelayForge local capacity and recovery

Measured 24 December 2026 on the existing checkout at f732368 with the four pre-existing editor and browser-test changes preserved. The comparison uses one runtime patch for SQLite lock handling, overload responses and counters. No deployment or live service was involved.

**Decision.** For this four-node canary, start at 8 submissions/s in waves of two, with two local workers and 16 active slots. In both trials the highest tested rate to finish all 80 waves without rejection was **16 offered/s**. At 20/s both trials reached the 12-canary ceiling. We did not resolve rates between those points. These are short-run observations with randomized worker polling. They do not establish continuous capacity, webhook limits, model speed or production SLOs.

**Proposed local objective.** At 8/s under healthy conditions, aim for at least 99% admissions without shedding, p95 admission under 100 ms and p95 completion under 1 s. Count 429s against the objective. Require zero duplicate effects and zero approval bypasses. Aim to recover a crashed summary task within 130 s. Revalidate across multiple long windows with realistic histories before relying on these targets. The 8/s ramp lasted only about three seconds.

## Reproduce

Use the existing checkout and installed dependencies on macOS. No .env, OAuth, database URL or test target is needed. Save stdout to a fresh path to retain a trial. Progress goes to stderr.

```sh
cd ~/Documents/RelayForge
git status --short
node --test
node scripts/capacity.mjs
```

For the baseline, use the same harness against the pre-patch runtime. For a comparison after review, run against the changed runtime. Avoid rolling back a working tree containing other edits. The captured [baseline](capacity-before.json) and [patched trial](capacity-after.json) record exact environment, phase durations, offered counts, distributions, fault timings and stop points. The separate historical [PostgreSQL report](../LOAD-REPORT.md) covers a different system.

- Host was an Apple A18 Pro with six logical CPUs and 8 GiB RAM, macOS 26.5.2 build 25F84, Darwin 25.5.0 arm64, Node 26.14.0 and SQLite 3.54.1. One coordinator with 256 MiB V8 old-space limit and two forked workers shared this Mac with the driver. No CPU pinning. Idle workers poll with 300–500 ms jitter.
- The harness forks the existing server on ephemeral loopback ports. An allowlisted environment supplies a private temporary HOME, fresh WAL database, random tokens, isolated mode and test adapter. The worker preload allows fetch only to its own local pool. The traffic uses no provider credentials. The canary executes trigger, transform, local summary and merge. Manual runs use the default urgent branch with simulated lookup and effect. Provider send tests use injected mocks.
- Bounds are 1,600 driver requests, 260 seconds checked between operations, 7 seconds per fetch, 8 seconds to drain each traffic stage and 130 seconds for lease recovery. Stop on unexpected responses, timeouts, worker exits, failed workflows, coordinator death or failed invariants. Stop increasing sustained load on the first 429, drain, then run independent fault probes. The one-wave burst is capped at 12. No retry storm or arbitrary destination option.
- System memory guard requires at least 10% free as reported by memory_pressure -Q. During traffic, sample coordinator and worker ps RSS and cumulative CPU about every 450 ms plus phase boundaries. Abort at 700 MiB summed RSS or three consecutive samples above 250% CPU within a stage. CPU uses 100% per core. RSS may count shared pages more than once. Short spikes can be missed. The driver is excluded. Crash recovery uses 500 ms polling. The deadline and guard checks are cooperative.
- Width means concurrent submissions per wave. Normal load uses six waves 500 ms apart. Ramps use 12 waves at each width. Sustained stages attempt 80 waves at each of 4, 5 and 6 until rejection. Ramps, sustained traffic and the ten slow-worker waves start at least 250 ms apart, with no catch-up flood. Slow mode holds each completion RPC for 400 ms. The burst follows a full drain.
- HTTP timings include body decoding and all admission responses, including 429. End-to-end times run from submission to observed success in the database, sampled roughly every 30–35 ms during traffic and drain. Nearest-rank p50/p95/p99 appear in milliseconds. Queue is sampled waiting_worker count including leased work. Peak counts submitted, admitted tasks still observed unfinished. Throughput counts completions divided by elapsed time including drain. Tiny samples and different early stops limit comparisons.

## Measurements

The baseline took 170.93 s for 550 driver requests. The patched run took 171.96 s for 585. Both include real lease expiry. The one-minute host load averages at start were 4.74 and 6.35 respectively. Sampled system memory free percentages stayed at or above 18% and 14% respectively. The 35 additional requests came from seven more waves before the saturation stop.

| Phase × width | Trial | Seconds | OK / sent | Done/s | HTTP p50/95/99 | End to end p50/95/99 | Peak / queue | CPU % | RSS MiB |
|---|---|---:|---:|---:|---|---|---:|---:|---:|
| normal × 1 | Before | 2.770 | 6 / 6 | 2.17 | 3.08 / 17.77 / 17.77 | 292.82 / 486.61 / 486.61 | 1 / 1 | 5.78 | 243.91 |
| normal × 1 | After | 2.797 | 6 / 6 | 2.14 | 4.35 / 12.2 / 12.2 | 276.92 / 494.7 / 494.7 | 1 / 1 | 5.72 | 244.28 |
| ramp × 1 | Before | 3.004 | 12 / 12 | 3.99 | 3.72 / 6.07 / 6.07 | 234.98 / 454.17 / 454.17 | 2 / 1 | 5.99 | 212.53 |
| ramp × 1 | After | 3.148 | 12 / 12 | 3.81 | 3.07 / 13.69 / 13.69 | 330.56 / 582.33 / 582.33 | 3 / 2 | 5.4 | 226.02 |
| ramp × 2 | Before | 3.165 | 24 / 24 | 7.58 | 4.44 / 10.82 / 11.41 | 362.54 / 603.22 / 603.64 | 6 / 4 | 7.27 | 194.91 |
| ramp × 2 | After | 3.212 | 24 / 24 | 7.47 | 2.99 / 9.55 / 11.51 | 249.65 / 478.81 / 479.03 | 4 / 4 | 7.78 | 204.31 |
| ramp × 4 | Before | 3.033 | 48 / 48 | 15.83 | 6.5 / 19.26 / 23.27 | 367.96 / 622.56 / 624.5 | 12 / 8 | 10.22 | 117.97 |
| ramp × 4 | After | 3.020 | 48 / 48 | 15.89 | 4.58 / 10.38 / 11.96 | 367.48 / 582.17 / 582.5 | 12 / 8 | 8.28 | 123.64 |
| sustain × 4 | Before | 20.642 | 320 / 320 | 15.5 | 4.35 / 29.87 / 118.35 | 329.81 / 579.52 / 616.52 | 12 / 8 | 8.14 | 133.5 |
| sustain × 4 | After | 20.213 | 320 / 320 | 15.83 | 4.48 / 12.28 / 14.39 | 306.41 / 555.11 / 623.81 | 12 / 8 | 9.7 | 170.3 |
| sustain × 5 | Before | 2.822 | 52 / 55 | 18.42 | 9.31 / 79.2 / 80.79 | 419.11 / 616.06 / 620.44 | 12 / 10 | 10.98 | 92.86 |
| sustain × 5 | After | 4.833 | 87 / 90 | 18 | 4.56 / 15.5 / 17.95 | 356.59 / 593.31 / 593.92 | 12 / 10 | 9.31 | 174.19 |
| burst × 12 | Before | 0.400 | 12 / 12 | 29.97 | 37.54 / 70.04 / 70.04 | 388.06 / 396.27 / 396.27 | 12 / 12 | 17.48 | 95.39 |
| burst × 12 | After | 0.456 | 12 / 12 | 26.34 | 11.26 / 13.07 / 13.07 | 438.71 / 440.15 / 440.15 | 12 / 12 | 19.76 | 167 |
| slow × 2 | Before | 4.738 | 20 / 20 | 4.22 | 6.68 / 19.54 / 48.4 | 1540.88 / 2248.49 / 2404.12 | 12 / 12 | 5.28 | 105.38 |
| slow × 2 | After | 4.542 | 20 / 20 | 4.4 | 3.87 / 7.25 / 9.31 | 1544.99 / 2247.24 / 2250.81 | 12 / 11 | 4.84 | 167 |

All traffic phases had zero unexpected HTTP errors, timeouts and failed accepted workflows. A failed assertion aborts without emitting a successful report. The 20/s stage shed 3/55 (5.45%) before and 3/90 (3.33%) after. These stopped on different waves, so the percentages are not evidence of improved capacity. The burst rate includes a single wave and cannot be sustained on that evidence. The sustained 16/s stage showed higher average CPU and peak RSS after the patch. With one trial per version and varying background load, no causal speedup or memory improvement is established.

### Lock contention and backpressure

A separate SQLite connection holds BEGIN IMMEDIATE. The driver submits one canary, issues GET /livez 20 ms later, releases the writer, then reuses the original key after the first response. Recovery measures release to replay response. Drain measures release to observed success. All values below are milliseconds.

| Hold | HTTP status | Write before → after | Liveness before → after | Replay before → after | Drain before → after |
|---:|---:|---:|---:|---:|---:|
| 80 | 201 | 99 → 87.64 | 80.76 → 1.16 | 21.24 → 6.49 | 499.14 → 296.5 |
| 800 | 201 | 879.04 → 821.16 | 858.98 → 1.81 | 90.86 → 27.03 | 248.33 → 123.19 |
| 800 | 201 | 896.38 → 828.66 | 882.33 → 9.49 | 105.87 → 31.85 | 264.97 → 96.17 |
| 5300 | 503 | 5211.4 → 5009.15 | 5319.78 → 3.76 | 65.58 → 56.16 | 540.05 → 633.25 |

Before, a native five-second busy wait blocked the coordinator event loop. After, only acquisition of BEGIN IMMEDIATE retries asynchronously with 5, 10, 20, 40 and then 50 ms delays and a five-second contention budget measured from enqueue. Normal SQLite busy handling is restored before yielding. The FIFO order remains. Transaction bodies, commits and external effects never enter this retry loop. The budget limits additional waiting on a busy lock, not overall request latency.

The long hold exceeded the configured budget and returned 503 in both trials. The patch includes Retry-After of one second for SQLite busy errors and full-run 429s. Honor that minimum, add jitter and reuse the same admission key. Do not blindly retry external writes. The forced lock trial deliberately retried on release to measure recovery. Liveness can now answer during contention. SQLite readiness still does not certify that a write lock can be acquired.

The patched trial counted four capacity rejections, 150 lock retries and two lock timeouts. During the longest hold, one coordinator tick logged a failure alongside the client 503. The baseline logged zero tick failures while the event loop was blocked. After release the patched workflow drained in 633 ms versus 540 ms before. Later work completed and readiness returned 200. Alert on repeated tick failures even when liveness is green.

The authenticated /metrics endpoint adds process-local counters relayforge_capacity_rejections_total, relayforge_sqlite_busy_retries_total and relayforge_sqlite_busy_timeouts_total. The last two cover SQLite transaction starts including background jobs. Counters reset on restart. A timeout does not necessarily correspond to a client error. Existing monitor snapshots cache gauges for 1.5 seconds.

### Correctness and recovery

The worker exits after claim and local computation, immediately before reporting completion. The supervisor forked its replacement in 2.016 s before and 2.013 s after. The same run succeeded in 120.467 s before and 120.512 s after, measured from worker exit detection. Both trials saw exactly two claims and preserved the upstream transform checkpoint. Replacement process startup does not release the original 120-second lease. We left fencing intact.

- Filling 16 slots with human-gated workflows produced 429 on a new key and 200 with the original ID on replay. No effect existed before approval. Two simultaneous decisions returned one 200 and one 400. Exactly one simulated effect was recorded and a new submission returned 201 after capacity freed. Remaining approvals were declined.
- The original 114 tests passed before changes. All 116 passed after, including new coverage of lock contention, FIFO ordering, no callback replay, liveness, retry headers, counters and deduplication at capacity. The new liveness assertion timed out on the baseline. Existing tests in test/operations.test.mjs and test/writes.test.mjs exercised mock provider acceptance with lost acknowledgement, database reopen, concurrent dispatchers, stale approvals and ambiguous outcomes. These establish local reservation and reconciliation behavior only.

## Architecture audit and remaining risks

| Area | Findings and implications |
| --- | --- |
| Admission and limits | src/server.mjs checks prior event keys inside the transaction before counting active runs across both engines. Webhooks require keys. Manual keys remain optional. Default capacity is 500, with canaries limited to 75% rounded up. Waiting approvals consume slots. The in-memory per-peer windows allow 600 webhook requests, 10 pair attempts and 8 agent operations per minute per limiter, bounded to 1,024 peers. These limits do not coordinate replicas. No global manual request quota. The active budget does not bound all pending HTTP requests or the promise queue. |
| HTTP and timeouts | src/http-security.mjs caps JSON at 64 KiB and headers at 16 KiB. Header, request and keepalive timeouts are 10, 15 and 5 seconds. These do not bound total application execution. Worker RPC timeout is 8 seconds. Provider sends have a separate 20-second timeout. |
| Scheduling and checkpoints | Every 150 ms the leader scans up to 32 due DAG runs, advancing up to 32 steps per run inside one transaction. Reaping and schedule checks are gated at 500 ms. Run JSON, steps, events and effects are persisted at transitions. Legacy execution scans the newest 100 runs and advances one eligible run per schedule check, a starvation risk outside this test. |
| Worker recovery | src/queue.mjs checks compatible workers in pages of 12, fences completions with a separate lease token and uses 120-second leases. Heartbeats run every 30 seconds. Non-agent renewals have a 240-second hard deadline. Transient read retries wait 2 seconds times attempt, normally up to three attempts. Agent reserve requires a distinct worker. A worker can appear online for 45 seconds after last presence. No evidence justifies reducing leases for all task types. |
| Writes | src/outbox.mjs reserves run and node before dispatch. Provider I/O happens outside the transaction. Expired 60-second dispatches and ambiguous responses require reconciliation. An unacknowledged effect can remain uncertain. Neither transport nor provider exactly-once behavior is guaranteed. |
| Database | Local SQLite WAL has one serialized writer and indexed DAG status and active rows. Other synchronous statements and large JSON scans can still stall the loop. PostgreSQL uses a 12-connection pool per coordinator, 4-second connect timeout, 8-second statement timeout, 10-second idle transaction timeout and a shared transaction advisory lock. Extra replicas can queue behind that lock. No PostgreSQL measurements in this comparison. |
| Health and deployment | /livez tests HTTP responsiveness. /readyz checks storage, election, shutdown and worker presence when needed. It cannot verify compatible capacity or provider delivery. deploy/cluster.yaml declares two coordinators behind a Service and four workers over mTLS. Coordinator requests are 250m CPU and 256 MiB with limits of 2 CPUs and 1 GiB. Workers request 100m and 128 MiB with limits of 1 CPU and 512 MiB. Readiness and liveness timeouts are 2 and 3 seconds. These manifests were inspected only. |

**What limited the test.** Worker polling and coordinator ticks keep multiple waves in flight. At 20/s, three waves of five can overlap before a 500–600 ms completion. Only 12 canaries fit. The observed 429s at that threshold, modest CPU use and longer queueing with delayed workers support this explanation. Lock contention was a separate availability issue. No evidence called for changing the capacity default, weakening human gates, retuning all leases or introducing a provider circuit breaker.

**Production work to validate separately.** Measure multi-host traffic with realistic workflow mixes, provider quotas and larger histories. Load balance across ready coordinators with distributed tenant quotas and bounded in-flight requests. Scale compatible workers on oldest runnable age and backlog, separating human waits. Measure PostgreSQL advisory-lock waits, pool occupancy, replication lag and failover before changing lock scope. Evaluate per-run locking, transactional quota reservations and indexed runnable rows while retaining unique event and effect constraints. Repeat long soaks, storage-failure and rolling-restart exercises before setting production objectives.
