# RelayForge local stall investigation

**Both final 60-second soaks passed.** All 2,640 canaries finished. No 429, timeout, duplicate worker completion or workflow over one second was observed in either final soak. The earlier four-second stall did not recur in the new 20/s baseline either. These tests narrow plausible causes and show improvements in measured delays. They cannot establish that the original event is eliminated.

## Results

Each link opens the complete trial. Seconds include queue drain. Completion times are milliseconds from client submission through the first observation of success. The baseline and intermediate 24/s trials stopped at the first wave containing a 429. These shorter windows are unsuitable for comparing rejection rates.

| Trial | Target/s | Seconds | Done/s | Done / sent | 429 | p50 | p95 | p99 | Max | Above 1 s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| [Baseline](soak-20-before.json) | 20 | 60.83 | 19.73 | 1200 / 1200 | 0 | 248.29 | 333.7 | 444.63 | 833.86 | 0 |
| [Batch + async probes](soak-20-batch.json) | 20 | 60.45 | 19.85 | 1200 / 1200 | 0 | 249.88 | 337.77 | 489.43 | 525.68 | 0 |
| [Final](soak-20-after.json) | 20 | 60.23 | 19.92 | 1200 / 1200 | 0 | 83.46 | 134.05 | 172.22 | 354.9 | 0 |
| [Baseline](soak-24-before.json) | 24 | 29.55 | 20.03 | 592 / 594 | 2 | 270.7 | 793.72 | 1840.34 | 2284.1 | 12 |
| [Batch + async probes](soak-24-batch.json) | 24 | 15.58 | 23.82 | 371 / 372 | 1 | 242.23 | 312.86 | 490.22 | 541.21 | 0 |
| [Final](soak-24-after.json) | 24 | 60.04 | 23.98 | 1440 / 1440 | 0 | 83.9 | 95.13 | 129.5 | 178.77 | 0 |

## Where time went

The earlier 20/s trial reported p99 claim wait of 3,995 ms, HTTP latency of 1,967 ms and end-to-end time of 4,279 ms. Those percentiles did not include correlated per-request traces. They need not describe the same event.

The new 24/s baseline recorded three SQLite commits taking 129, 254 and 154 ms in close succession. A 443 ms coordinator loop gap and several slow HTTP responses overlapped these writes. Later a synchronous ps resource check occupied the driver for 661 ms. Coordinator, driver and worker gaps also coincided during the trial. The baseline reached a maximum claim wait of 2,150 ms. Its diagnostic log reached the original 100-record cap before the final wave. The newer logs allow 500. Neither baseline recorded a SQLite busy retry or timeout. A slow commit can still block the main loop without reporting a busy lock.

The 20/s final p95 wait for the initial coordinator step fell from 137 to 30 ms. The wait from worker result to merge fell from 148 to 22 ms. At 20/s the median HTTP admission took 10.2 ms versus 6.16 ms before. Holding a small group for commit can add admission latency. At 24/s final CPU consumption was higher than in the shorter baseline, and host load was lower. Different host conditions and one final window per rate limit attribution.

| Trial | Target/s | HTTP p95 ms | Claim p95 ms | Merge p95 ms | Peak waiting / active | CPU % | RSS MiB | Starting load |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 20 | 27.07 | 41 | 148 | 5 / 10 | 11.54 | 164.02 | 6.03 |
| Batch + async probes | 20 | 22.51 | 26 | 147 | 10 / 10 | 11.38 | 162.91 | 18.23 |
| Final | 20 | 29.62 | 24 | 22 | 5 / 10 | 10.39 | 150.31 | 6.72 |
| Baseline | 24 | 69.51 | 171 | 156 | 10 / 12 | 9.31 | 196.34 | 9.09 |
| Batch + async probes | 24 | 18.96 | 41 | 147 | 6 / 12 | 12.39 | 154.7 | 10.10 |
| Final | 24 | 19.04 | 17 | 22 | 6 / 6 | 12.24 | 184.23 | 5.50 |

## Changes and safeguards

1. Local SQLite admissions for manual DAG runs, webhooks and canaries share one durable transaction for up to eight requests arriving within a nominal 3 ms window. Each request checks its own key, identity where required, workflow and capacity. Savepoints isolate invalid requests. The database must commit before any successful or duplicate response. A database failure can reject the entire group. Retry with the same key. PostgreSQL, approvals, worker leases and provider dispatch do not use this grouping.
2. The test driver now runs resource checks asynchronously, allowing one outstanding probe of each kind. Command timeouts and errors still stop the trial. This reduced a measurement hazard. It cannot prevent a server-side stall.
3. After the intermediate 24/s trial filled all 12 slots, a local wakeup was added for committed admissions and worker results. One 20 ms timer coalesces pending signals. The same coordinator tick checks leadership, stops overlapping work and respects due times and approval gates. The 150 ms periodic scan remains as fallback.
4. Five new regression tests cover deduplication and quota ordering, partial rollback, group size, database and deferred commit failures, and scheduler notification after authenticated completion. All 130 regression tests passed.

The [separate fault suite](soak-faults.json) repeated the 20/s and 24/s stages for 80 waves each without rejection. At the forced approval limit, a new request returned 429 with retry guidance and a duplicate returned its original ID. Concurrent decisions produced one simulated effect. The 5.3-second writer lock caused a 503, a worker communication warning and 1 failed coordinator tick. Liveness responded in 2.21 ms. After the lock tests, a forced child exit recovered in 2.331 s with two claims, one committed result and the upstream checkpoint intact.

## Reproduce

Run each command separately from the existing checkout with installed dependencies on macOS. The driver uses fresh loopback ports, temporary HOME and SQLite WAL database, two isolated workers, a test adapter, local summaries and no live provider workflow. No external target is accepted. The machine used an Apple A18 Pro, six logical cores, 8 GiB RAM, Darwin 25.5.0, Node 26.14.0 and SQLite 3.54.1.

```sh
cd ~/Documents/RelayForge
node --test
node scripts/capacity.mjs --soak 20
node scripts/capacity.mjs --soak 24
node scripts/capacity.mjs
```

Each soak warms up and ramps before 240 waves of five or six submissions with a 250 ms minimum interval. The driver never sends catch-up waves. The 16 active slots and 12-canary ceiling are unchanged. Each invocation retains the 1,600-request and 260-second limits, 7-second fetch deadline, 8-second normal drain limit, memory and CPU guards, unexpected failure stops and first-rejection stage cutoff. The coordinator heap limit is 256 MiB. Resource guards require at least 10% system memory free and summed RSS below 700 MiB, with a stop after three consecutive CPU samples above 250% of one core. Samples are approximate and exclude the driver.

The JSON includes nearest-rank p50/p95/p99 arrays, per-stage maxima, elapsed time, health counters and timestamped slow observations. A 50 ms timer records gaps above 150 ms. SQLite operations and resource probes above 50 ms, HTTP above 150 ms and workflows above 500 ms are captured. The driver checks stored completion roughly every 30–35 ms. Stage timings from recorded events use wall time. End-to-end and HTTP latency use monotonic clocks. The fault suite remains separate from the steady-state measurements.

These results apply to the local synthetic graph only. Retain backpressure and monitor long commits, host contention and scheduler delay. A single 60-second pass cannot establish continuous service capacity or exclude a rare recurrence.
