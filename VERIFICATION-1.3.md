# RelayForge 1.3.0 verification

Scope is the private local Command Centre, 23 December 2026. No external write or real OAuth grant was attempted. Release evidence uses Chrome on the installed instance and a separate disposable run of the same application.

| Capability | Status | Evidence and limits |
|---|---|---|
| Preservation and launcher | Implemented & Verified | 58 baseline tests. Git 229863b captured approved changes. Both original and pre-switch SQLite copies matched the installed studio run, six graph runs, two preferences, one revision, zero delivery keys and zero grants. Four approvals remain pending. |
| Canvas, navigation, agents | Implemented & Verified | Chrome checked 15 views, 11 portrait SVGs, five standby slots, all four independent pointer moves, wire changes, node counts, arrow keys, infinite preview, pause, resume, reduced motion and mobile page width. Manual review against the local approved implementation. No independent Figma pixel comparison or exhaustive accessibility audit. |
| OAuth inventory and governance | Implemented & Verified | Isolated tests cover expiry, revocation, redacted errors, account replacement, scope, state, PKCE and three mocked provider receipts. Both legacy panels remain. SQLite sessions reject anonymous, cross-workspace, elevated, stale and cross-origin API requests. |
| Live Gmail, Sheets, Slack | Blocked | No client credentials, authorized accounts or approved writes. Google test is local validation only. No actual external receipt. |
| Durable execution | Implemented & Verified | Five forced primary failures in a saved disposable workflow reached reserve workers. Human approval recorded one simulated effect. Separate crash test accepted one mocked send, lost acknowledgement, reopened the file and stopped at uncertain with one acceptance. Stale leases, cancellation and bounded failure tested. |
| Backup and releases | Implemented & Verified | Live SQLite snapshot and quarantined isolated restore passed. Synthetic encrypted grant tested with correct and wrong keys. Invalid settings, unsupported schema, stale releases, promotion, rollback, retention and readiness checked. No data deletion or rollback on the installed workspace. |
| Monitoring, recommendations and RSI | Implemented & Verified | Recorded events support completion, failure, recovery, duplicate counts, wait times, attempt labels and advice. Existing evaluation gates, approved promotion and rollback passed. Benchmarks are synthetic. |
| Model independence and cost | Partial | Separate processes can share the same provider. No independently hosted reserve model. No cost or token telemetry. Apple inference was not re-certified for this release. |
| Linux and packaging | Partial | 13 tests passed using Node 24.24.0 in a local Linux ARM64 VM with a deterministic adapter. Docker runtime and production image launch unverified. |
| PostgreSQL resilience | Partial | 100 synthetic runs at concurrency 8, two coordinators, three workers, zero failed or duplicate completions, p95 submission 24 ms and leadership recovery 3119 ms. A local test-driven promotion resumed in 172 ms with 40/40 runs and none missing. One machine, no production traffic. |
| Multi-host deployment | Blocked | No authorized cluster or public deployment. No production identity, TLS ingress or real host outage validation. |
| Independent model, billing telemetry, replicated audit export | Planned | Require approved providers, privacy controls and target environment. |

## Reproduce

Use the existing checkout with its historical community test dependency, or the supplied archive with local fixture files. Run `npm ci`, then `npm test` (69 passed, zero skipped) and `npm run test:browser` (installed Chrome required). For the installed browser check use `RF_APPROVE_CHECK=1 npm run test:browser -- --read-only` only on the trusted local 4173 instance. It pairs a temporary owner browser, records the audit event, inspects an unsaved team template and signs out. It does not save or execute a user workflow. RF_SHOTS can designate a private existing screenshot folder. Never publish captures without reviewing their contents.

The Linux subset ran agent-pipeline, governance, release, operations and analytics tests in an isolated ARM64 VM. For PostgreSQL use `RUNS=100 CONCURRENCY=8 npm run local:load` and `npm run db-drill` with local PostgreSQL tooling. These are bounded synthetic drills. See [operations](OPERATIONS-1.3.md) for rollback and production gaps.

## Failures and residual risks

The initial Chrome selector matched both the draggable Evidence tool card and its form field. An exact accessible label resolved it. Final isolated and installed passes were green. The crash, unsupported migration and degraded readiness tests intentionally exercised failure paths. A previous historical cloud lab browser timeout is unrelated and remains unverified. No hosted lab was changed.

The local terminal is privileged. Protect OS access, sessions, the original key, snapshots and workflow payloads. Audit records are not tamper-proof. Recovery from an old snapshot requires provider reconciliation. External exactly-once delivery cannot be guaranteed. Workspace roles apply to managed local SQLite. Cluster identity and authorization, independent host failure, full PostgreSQL restore, real OAuth and complete accessibility coverage require additional testing.
