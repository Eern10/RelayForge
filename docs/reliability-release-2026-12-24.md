# RelayForge reliability and scalability update — 24 December 2026

## What changed

- Search/filter execution history and guard Gmail delivery evidence. These four files were already published in commit `94c8113` and are preserved.
- Bound SQLite lock waits and retain serial writer behavior, return retry guidance on overload or contention, and expose contention metrics without workflow payloads.
- Revoke leases promptly on a confirmed local worker exit for supported deterministic/local tasks. Preserve attempt limits, prior checkpoints, distinct worker identities, approval gates, and provider safety.
- Wake idle workers after committed work and coalesce coordinator wakeups after local admissions and worker results. Periodic polling remains the fallback.
- Batch up to eight short SQLite admissions with savepoints. Responses are resolved after successful commit; storage or commit failure does not acknowledge a write. PostgreSQL, external effects, approvals and worker leases do not enter the admission batch.
- Add a bounded loopback-only capacity harness, asynchronous resource probes, regression tests, recovery evidence and documented stop conditions. Existing Docker CI and both architecture diagrams remain intact.

## Evidence

This release snapshot was tested against the current upstream main plus the reviewed changes: **130/130 automated tests passed**, with the separate historical community fixture supplied locally for its existing tests. All 37 security assessment probes passed. A checkout without that separately maintained fixture cannot run its cloud test unchanged. No live provider calls or production traffic were used.

- [Capacity and fault measurements](capacity.md)
- [Worker exit recovery](worker-recovery.md)
- [Throughput comparison](throughput.md)
- [One-minute soak and fault tests](soak.md)
- [Five-minute synthetic soak results](five-minute-soaks.md): 6,000/6,000 at nominal 20/s and 7,200/7,200 at nominal 24/s, with no rejected, failed or timed-out workflows for those two particular trials. p95 completion time 98.53 ms and 99.45 ms respectively; at 24/s all twelve canary slots were briefly occupied.

These are synthetic results on one Mac, with two workers and bounded canaries. They do not establish production-scale reliability, provider throughput, continuous capacity, or a guaranteed service level.

## Follow-up experiment: not enabled in this release

An additional prototype combined a background passive WAL checkpoint and an atomic final pure merge/transform after worker completion. The prototype's four existing targeted unit tests and related regression cases passed, but comparative load evidence is mixed. It is not included in the released runtime, and remains in the local development checkout for investigation.

| Nominal offer | Trial | Completed / sent | Rejected | End-to-end p95 | p99 | Max commit |
|---|---|---:|---:|---:|---:|---:|
| 20/s | [Fresh baseline](commit-20-before.json) | 6,000/6,000 | 0 | 106.06 ms | 173.53 ms | 199.876 ms |
| 20/s | [Prototype](commit-20-after.json) | 6,000/6,000 | 0 | 111.83 ms | 355.28 ms | 314.419 ms |
| 24/s | [Stopped baseline](commit-24-stopped.json) | 2,970/2,976 | 6 | 104.54 ms | 168.63 ms | 2011.79 ms |
| 24/s | [Repeat baseline](commit-24-before.json) | 7,200/7,200 | 0 | 105.14 ms | 154.51 ms | 96.948 ms |
| 24/s | [Stopped prototype](commit-24-after.json) | 2,315/2,316 | 1 | 91.05 ms | 352.76 ms | 506.08 ms |

The stop-on-rejection guard worked. The 24/s prototype ran for about 98 seconds; do not compare it as a full five-minute trial. Although the prototype reduced the 20/s median and average outstanding work, tail latency worsened and a 24/s rejection persisted. The remaining bottleneck requires separate controlled comparison of the two changes before promotion. The underlying SQLite durability and admission guards must remain unchanged.
