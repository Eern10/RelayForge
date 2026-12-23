# RelayForge 0.7 • Local load and recovery results

Three isolated runs used PostgreSQL 17.12, Node 26.14, two coordinator processes and four worker processes on one Apple Silicon Mac. Worker traffic used mutual TLS. These are measurements of a synthetic workflow, not capacity predictions for provider integrations or separate machines.

| Metric | Initial large test | Extended test | Final large test |
|---|---:|---:|---:|
| Workflow submissions | 1,000 | 200 | 1,000 |
| Concurrent submitters | 32 | 12 | 32 |
| Observed takeover | 4.289 s | 3.069 s | 5.185 s |
| Submission p50 | 247 ms | 27 ms | 358 ms |
| Submission p95 | 372 ms | 37 ms | 912 ms |
| Submission p99 | 384 ms | 39 ms | 990 ms |
| Total time through drain | 14.674 s | 8.615 s | 19.050 s |
| Completed workflows per second | 68.15 | 23.21 | 52.49 |
| Failed workflows | 0 | 0 | 0 |
| Duplicate committed worker completions | 0 | 0 | 0 |

Each workflow ran a trigger, text transform, worker statistics task and merge. Half of the submissions went to the initial pair before the test killed the leader with work outstanding. The remaining traffic went directly to the survivor. Takeover time includes polling until the database showed a newer leadership term. Submission latency measures HTTP acceptance, not full execution. Total drain time includes the crash, replacement startup and recovery. The tests checked all run IDs, final outputs, completion counts and a duplicate webhook replay.

The extended and final tests also suspended the new leader, verified a second promotion, resumed the stale process and confirmed that it stayed on standby. A forced overdue schedule produced exactly one catch-up run. These checks ran outside the timed workload. The workload raised the active-run cap above the test size to avoid admission throttling.

Both 1,000-run measurements are shown because performance varied. Use the slower run when planning an initial pilot. The test did not measure gateway rerouting, a physical host outage, database failover, long-duration saturation, external side effects or an actual Kubernetes rollout.

Additional checks passed for 30 automated tests, all five Kubernetes resources against strict Kubernetes 1.33 schemas, browser loading and node selection, and a trial SQLite-to-PostgreSQL import with one revision, three graph runs and one research run.
