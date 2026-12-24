# RelayForge five-minute soak tests

Both isolated trials passed on 24 December 2026. All 13,200 measured workflows completed, with zero rejections, timeouts, failed workflows, coordinator tick errors or SQLite busy retries. No workflow exceeded one second. Neither run reproduced the earlier four-second delay. The 24/s trial briefly used all 12 canary slots. This leaves little headroom for slower tasks.

## Investigation

- **20/s** — The slowest wave occurred about 57 seconds in. A 626 ms synchronous SQLite commit overlapped a 682 ms coordinator timer gap and five slow HTTP responses. The slowest workflow took 748 ms overall, with 638 ms from creation to the queued worker step. The worker completed three milliseconds after claim. This points to commit latency in that wave. No lock retries were recorded.
- **24/s** — The slowest measured workflow took 802 ms around 45 seconds in. Stored timestamps place creation to merge at 169 ms. Driver timer gaps of 443 ms and 386 ms overlapped the wave. The driver measured completion 235 ms after the recorded merge. These are overlapping observations, not additive durations. A separate 368 ms SQLite commit overlapped a 392 ms coordinator timer gap near 267 seconds. It did not coincide with the worst wave.
- **Memory** — Coordinator median heap stayed near 12–13 MiB. Worker median heaps rose during warmup and settled around 23–25 MiB during minutes three to five. At 20/s, worker median resident memory rose to 68–73 MiB in the last minute and fell to 41–43 MiB after drain. At 24/s it peaked around minute three and fell during continued traffic. Worker heaps did not return to their initial levels during the short idle observation. No sustained leak pattern was established. A five-minute run cannot rule out slow retention. Database growth tracked completed runs, with the WAL near 4 MiB.
- **Scope** — The data support these specific synthetic rates for these windows. They cannot establish continuous capacity, performance of real providers or the cause of the original four-second incident. No runtime changes were made for these tests.

## Comparable traffic

The target is the nominal offered rate. Measured completions per second include drain. End-to-end times include client submission, admission, scheduling, worker processing, result merge and the driver’s observation delay. All latency values are milliseconds. RSS is the sampled peak sum for the coordinator and two workers. CPU uses one core as 100%.

| Target | Seconds | Done / sent | Done/s | p50 | p95 | p99 | Max | Over 1 s | CPU % | Peak RSS MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [20/s](five-minute-20.json) | 301.68 | 6,000 / 6,000 | 19.89 | 87.35 | 98.53 | 159.22 | 747.58 | 0 | 11.38 | 217.38 |
| [24/s](five-minute-24.json) | 301.73 | 7,200 / 7,200 | 23.86 | 88.12 | 99.45 | 122.91 | 801.85 | 0 | 12.66 | 263.08 |

| Target | HTTP p95 | Time to queue p95 | Claim wait p95 | Worker p95 | Merge wait p95 | Peak waiting / active | Min system free |
|---|---:|---:|---:|---:|---:|---:|---:|
| 20/s | 23.02 | 30 | 20 | 6 | 22 | 5 / 8 | 18% |
| 24/s | 24.65 | 31 | 19 | 4 | 22 | 6 / 12 | 18% |

Percentiles are independent. Queue counts sample waiting_worker, including leased tasks. Active counts unfinished admitted canaries. Wave checkpoints below are taken every 240 waves without pausing traffic. Timings use the workflows observed complete during each interval. DB and WAL are the SQLite database and its write-ahead log.

| Rate | Elapsed s | Sent | Done | Pending | p95 ms | Max ms | DB MiB | WAL MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 20/s | 60.74 | 1200 | 1200 | 0 | 132.91 | 747.58 | 2.91 | 3.99 |
| 20/s | 121.04 | 1200 | 1200 | 0 | 97.33 | 246.84 | 5.5 | 4 |
| 20/s | 181.3 | 1200 | 1200 | 0 | 95.33 | 122.31 | 8.17 | 4.01 |
| 20/s | 241.56 | 1200 | 1200 | 0 | 97.2 | 110.71 | 10.74 | 4.01 |
| 20/s | 301.68 | 1200 | 1200 | 0 | 96.84 | 131.79 | 13.42 | 4.01 |
| 24/s | 60.58 | 1440 | 1440 | 0 | 99.04 | 801.85 | 3.41 | 3.98 |
| 24/s | 120.89 | 1440 | 1440 | 0 | 96.45 | 161.99 | 6.57 | 4.02 |
| 24/s | 181.18 | 1440 | 1440 | 0 | 97.54 | 170.39 | 9.74 | 4.02 |
| 24/s | 241.45 | 1440 | 1440 | 0 | 101.14 | 223.42 | 12.88 | 4.02 |
| 24/s | 301.72 | 1440 | 1440 | 0 | 102.29 | 490.27 | 16.01 | 4.02 |

## Process memory

Each entry is the median of samples taken every two seconds in each elapsed minute, starting at the first measured wave. The last column covers the 12-second idle observation after drain. Heap is V8 heap in use. RSS includes native allocations, caches and mapped pages. No forced garbage collection was used. All values are MiB.

| Target | Process | Metric | 1 | 2 | 3 | 4 | 5 | Idle |
|---|---|---|---:|---:|---:|---:|---:|---:|
| 20/s | coordinator 67452 | HEAP | 12.6 | 12.8 | 12.1 | 11.7 | 12.1 | 11.9 |
| 20/s | coordinator 67452 | RSS | 40.7 | 42.5 | 38.5 | 39.0 | 40.4 | 34.4 |
| 20/s | worker 67454 | HEAP | 14.6 | 15.1 | 24.4 | 24.3 | 24.0 | 24.5 |
| 20/s | worker 67454 | RSS | 37.7 | 39.5 | 61.8 | 68.9 | 73.3 | 41.3 |
| 20/s | worker 67455 | HEAP | 14.1 | 20.0 | 23.6 | 24.3 | 24.5 | 26.4 |
| 20/s | worker 67455 | RSS | 39.4 | 47.9 | 71.0 | 73.0 | 68.0 | 42.8 |
| 24/s | coordinator 68734 | HEAP | 13.0 | 13.2 | 12.6 | 12.2 | 11.7 | 11.8 |
| 24/s | coordinator 68734 | RSS | 46.1 | 42.7 | 41.4 | 40.5 | 37.9 | 33.7 |
| 24/s | worker 68737 | HEAP | 15.6 | 22.2 | 22.8 | 25.1 | 24.3 | 30.6 |
| 24/s | worker 68737 | RSS | 47.1 | 65.9 | 76.8 | 57.7 | 40.8 | 41.1 |
| 24/s | worker 68738 | HEAP | 14.8 | 21.7 | 24.1 | 23.2 | 23.9 | 27.8 |
| 24/s | worker 68738 | RSS | 46.8 | 67.1 | 75.7 | 56.0 | 42.5 | 39.7 |

## Reproduce

On the existing checkout, run each command separately. Standard output is the JSON report. Progress goes to standard error.

```sh
cd ~/Documents/RelayForge
node scripts/capacity.mjs --soak 20 --five-minutes
node scripts/capacity.mjs --soak 24 --five-minutes
node --test
```

The tests ran sequentially on the Apple A18 Pro Mac with six logical cores, 8 GiB RAM, Darwin 25.5.0, Node 26.14.0 and SQLite 3.54.1. Each invocation used one fresh temporary HOME and SQLite WAL database, ephemeral loopback ports, two isolated workers, a 256 MiB coordinator old-space limit, 16 active slots and the 12-canary ceiling. The trigger, transform, local summary and merge workflow has no external provider calls. Each recorded run had one worker claim and one successful worker completion. All 130 regression tests passed.

Each run starts with 90 warmup and ramp workflows excluded from the measured window. The measured stage submits 1,200 waves of five or six canaries at least 250 ms apart, without catch-up traffic. No resets or forced collections occur between minutes. The additional 12 seconds after drain are for observation only. One-minute mode and the default fault suite retain their original budgets. Five-minute mode limits requests to 1,600 per rolling minute and 6,093 or 7,293 overall including probes. Each 240-wave segment retains a 260-second guard, with a 375-second overall deadline. The original first-rejection stop, failed workflow assertions, 7-second HTTP timeout, 8-second drain deadline, 10% system memory minimum, 700 MiB service RSS limit and three consecutive samples above 250% CPU stop remain active. Guards are cooperative.

The raw evidence includes full per-process memory samples and timestamped slow operations. Percentile arrays give p50, p95 and p99. Server event timestamps use wall time. The driver uses monotonic elapsed time and polls for completion about every 30–35 ms. CPU and peak RSS use separate process samples about every 450 ms. Sampling may miss spikes and RSS can double-count shared pages.
