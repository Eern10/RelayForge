# Local worker crash recovery

The existing RelayForge checkout recovered the isolated summary workflow in **278 ms** after a confirmed child exit. The fresh baseline took **118.62 s**. This is one paired fault injection, not a percentile or a production guarantee.

| Measurement | Before | After |
| --- | ---: | ---: |
| Exit notification to observed successful workflow | 118,617.22 ms | 278.33 ms |
| Exit notification to replacement fork | 2,047.67 ms | 2,010.52 ms |
| Claims for the interrupted summary | 2 | 2 |
| Successful results committed per node | 1 | 1 |
| Explicit worker exit events in the workflow | 0 | 1 |
| Sustained 16/s stage | 320/320 | 320/320 |
| Sustained stage completion p95 | 488.43 ms | 580.32 ms |
| Total trial duration | 168.09 s | 49.75 s |

A surviving worker completed the run before the supervisor forked a replacement. The original 120-second lease starts at claim, before exit detection. The driver measures from the exit notification and observes completion about every 25 ms. Polling jitter, host load and available workers affect recovery. These trials establish no improvement in normal throughput.

## Mechanism and limits

Only uniquely credentialed, locally supervised SQLite workers without a shared remote listener qualify. On actual child exit the coordinator revokes the credential. It rechecks authentication inside queued worker transactions. In a serialized transaction it removes stale presence, matches active leases to the exited identity, revokes the matching token, records the exit and makes eligible work available within the original attempt budget. Completed, cancelled and backed-off work has no active lease to revoke. Exhausted attempts fail. A failed cleanup rolls back and leaves ordinary expiry as the fallback.

The fast path covers in-process summary computation and the deterministic test adapter. Test agents still need a distinct reserve worker. Network reads, native models, shared or remote workers, silent hangs and coordinator loss retain their existing lease behavior. A local process exit cannot prove that an external request or a native subprocess stopped. Human decisions and the provider outbox stay separate.

The fault occurs **after computation but before completion reporting**. A pure computation can run again when its result was lost. The guarantee tested here is one accepted completion and preservation of prior checkpoints. No external delivery was attempted. The separate mocked outbox tests cover ambiguous sends and duplicate reservations.

## Verification

Both runs used the same harness on the Apple A18 Pro Mac, six logical CPUs, 8 GiB RAM, Node 26.14.0 and SQLite 3.54.1. Each used a private temporary HOME, fresh WAL database, loopback server, two workers and 16 active slots. The suite ran the same ramps, bounded burst, slow workers, approval saturation, lock holds and worker crash. At 20/s both trials stopped that stage on three 429s. During the forced 5.3-second database lock both observed one failed coordinator tick and recovered. The original capacity reports remain unchanged.

All 122 tests passed. Six new tests exercise revoked credentials while queued, stale completion and renewal, competing claims, explicit approval, bounded retries, reserve identity, unchanged external leases and transactional rollback.

Run from the existing checkout with installed dependencies. The harness launches its own isolated server and writes JSON to stdout.

```sh
cd ~/Documents/RelayForge
node --test
node scripts/capacity.mjs
```

See the [baseline trial](recovery-before.json) and [patched trial](recovery-after.json) for phase timings, CPU, memory, queue depth and recovery evidence.
