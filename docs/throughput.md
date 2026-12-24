# Local worker throughput

**Result.** One patched repeat sustained all 80 waves at both 20 and 24 submissions/s. The first patched trial hit a stall at 20/s. Treat 20/s as a candidate for longer local testing. The data do not establish a reliable maximum or production capacity. Keep 16/s as the conservative tested setting for this particular canary when occasional rejections are unacceptable, with headroom below that for longer or mixed workloads.

## Comparable stages

Wave width × four gives the nominal rate. Done/s includes drain. All timing columns below are p95 milliseconds. Waiting counts sampled waiting_worker runs including active leases. Active counts all observed unfinished canaries. CPU is percent of one core summed across coordinator and workers. RSS is peak summed MiB. All trials used the same safety cutoff, which ends the sustained ramp at the first wave with a 429.

| Trial | Offered/s | Seconds | Completed / sent | 429 | Done/s | Claim wait | End to end | Waiting / active peak | CPU % | RSS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 16 | 20.64 | 320 / 320 | 0 | 15.5 | 362 | 600.16 | 8 / 12 | 8.67 | 112.89 |
| Baseline | 20 | 2.27 | 44 / 45 | 1 | 19.42 | 323 | 593.87 | 10 / 10 | 9.27 | 125.13 |
| Patched | 16 | 20.14 | 320 / 320 | 0 | 15.89 | 18 | 326.47 | 4 / 8 | 10.83 | 163.13 |
| Patched | 20 | 16.05 | 243 / 245 | 2 | 15.14 | 37 | 1991.65 | 5 / 11 | 8.04 | 149.41 |
| Repeat | 16 | 20.18 | 320 / 320 | 0 | 15.86 | 21 | 338.32 | 4 / 8 | 10.76 | 130.67 |
| Repeat | 20 | 20.06 | 400 / 400 | 0 | 19.94 | 22 | 309.45 | 5 / 10 | 10.97 | 121.86 |
| Repeat | 24 | 20.11 | 480 / 480 | 0 | 23.86 | 23 | 336.15 | 6 / 12 | 12.78 | 143.97 |

At 16/s, waiting for workers took 362 ms at p95 in the baseline, compared with 12 ms from claim to completion. After the change, the claim wait was 18–21 ms. The observed waiting queue halved and CPU rose by about two percentage points of one core. Merge still waits for a coordinator tick. Peak RSS varied between runs.

At 20/s, the baseline stopped on wave 9, the first patched trial on wave 49 and the repeat completed 80 waves. The first patched run recorded p99 claim wait of 3,995 ms and p99 HTTP latency of 1,967 ms. Starting one-minute host loads were 4.41, 13.45 and 7.58 respectively. These observations cannot identify the cause of the stall. Unequal stage lengths preclude a direct rejection-rate comparison. At 24/s the repeat used all 12 canary slots at peak, leaving little margin for a slow wave. In the forced 400 ms slow-worker stage, completion throughput remained around 4.5/s.

## What changed

The coordinator now sends a small notification to each locally managed SQLite worker after a batch containing new worker jobs commits. A sleeping child wakes to make its normal authenticated claim. The notification carries no task, token or authority. One pending notification per child and one remembered signal per worker limit redundant requests. A busy worker continues its current job. A failed or missed notification falls back to the existing 300–500 ms poll. Remote coordinators are unchanged.

Admission limits, rate limits, the 150 ms coordinator tick, transaction boundaries, worker count, claim fencing, retry budgets, approval gates, crash recovery and the provider outbox are unchanged. Three new tests cover wakeups, coalescing, fallback polling and blocked or disconnected channels. All 125 tests passed.

All three trials verified one successful worker completion per ordinary canary, approval and duplicate handling under saturation, the expected 429 with retry guidance, and readmission once capacity freed. Each forced 5.3-second lock caused one failed coordinator tick and a 503 with retry guidance. Each crash had two claims and a single committed result. Crash recovery measured 2.275, 0.568 and 2.266 seconds respectively immediately following the contention probes. The baseline and repeat logged a worker RPC or lease warning during fault testing.

## Reproduction and evidence

Run from the existing checkout on macOS with installed dependencies. Each invocation uses a fresh temporary home and SQLite WAL database, two child workers, 16 active slots, the 12-canary ceiling, a 256 MiB coordinator old-space limit, loopback-only traffic and synthetic data. The host was an Apple A18 Pro with six cores and 8 GiB RAM, Node 26.14.0 and SQLite 3.54.1. No live provider requests were required.

```sh
cd ~/Documents/RelayForge
node --test
node scripts/capacity.mjs
```

Each trial runs normal traffic, ramps, up to 80 waves per sustained stage spaced at least 250 ms apart, a burst of 12, delayed completions, approval saturation, lock contention and a worker crash. The driver retains the 1,600-request and 260-second guards, memory and CPU cutoffs and error stops. It measures HTTP and observed end-to-end time with a monotonic timer. Stage breakdowns use persisted run timestamps for creation to queue, queue to claim, claim to completion and completion to merge. Arrays in the raw JSON are p50, p95 and p99 in milliseconds. Percentiles are computed independently.

See the [baseline](throughput-before.json), [first patched trial](throughput-after.json) and [unchanged repeat](throughput-repeat.json).
