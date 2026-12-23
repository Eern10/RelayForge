# RelayForge v1.3 — HTTP hardening follow-up (23 Dec 2026)

The STRIDE register distinguishes inherent threat priority from a **provisional local residual assessment**. A lower rating is not certification or a statement that production is secure.

Implemented:
- Bounded pairing and webhook admission (10 and 600 requests per minute per actual socket peer respectively), with HTTP 429/Retry-After and bounded peer state. Forwarded headers are not trusted. This is a per-process defense; configure shared/layered ingress rate limiting for production.
- 64 KiB JSON payload bound for declared and streamed bodies, strict JSON object validation, 413/415/400 errors, and request/header timeouts for coordinator and worker HTTP servers. Unsupported bytes are not accumulated into memory indefinitely.
- Document security headers: deny framing, no referrer, camera/microphone/geolocation disabled, CSP base/object/form restrictions, HSTS for configured HTTPS origin only.
- Existing role enforcement, approvals, OAuth encryption, outbox, audit, UI and worker routing retained. No account grants or external writes.

Validation:
- 72/72 automated tests passed (69 baseline + 3 new HTTP security tests).
- New isolated tests: bounded limiter and reset, security headers, forged forwarded-header pairing burst rejected, malformed and oversized declared/chunked payloads rejected, existing authorized session and graph preserved.
- Existing disposable browser regression passed all 15 views, 11 portraits, 5 standby slots, draggable cards, workflows/approval and 5 failovers.
- Local server restarted gracefully only when the database contained no active jobs except pending approvals. Readiness and hardened headers verified; two succeeded runs and four pending approvals preserved.

Risk reduction (local scope, estimated after controls):
| Threat | Inherent priority | Provisional residual | Why / remaining |
|---|---|---|---|
| Spoofing | High | Medium | Pairing rate limit and verified identity controls; production identity and TLS still need validation. |
| Tampering | High | Medium | Strict payload boundary and immutable snapshots; full route review remains. |
| Repudiation | Medium | Medium | Existing audit retained; tamper-evident external export still pending. |
| Information disclosure | High | Medium | Additional browser controls and existing scoped encrypted credentials; egress, isolation, and key rotation need production proof. |
| Denial of service | High | Medium | Bounded ingress, body and request limits plus workload controls; distributed abuse and real load testing remain. |
| Elevation of privilege | High | High | Existing RBAC and approval tests are helpful; untrusted-code/tool isolation and production authentication require independent security validation. |

Before public deployment: review proxy quotas and TLS, real OAuth grants, provider-level failover, strict process/container isolation, independent security review, audit integrity, comprehensive production role/tenant tests and recovery drills. Do not claim zero risk, production readiness, or a penetration-test result.

## Controlled security assessment follow-up (23 Dec 2026)
- Initial 33 isolated probes: 31 passed; malformed pairing JSON created an unapproved challenge (no authentication granted), and the historical studio did not honor the shared workflow admission cap.
- Fixed both: validate JSON before pairing, enforce shared capacity across DAG and legacy workflow admissions/repair and report combined active count.
- Retest: 37/37 isolated probes passed, including both directions of admission pressure, denial of forged or unauthorized sessions, role changes, origin and host checks, webhook authentication and workspace scope.
- Added isolated worker identity test: absent or forged worker bearer credentials and browser-origin claims rejected before job dispatch. Existing OAuth fixture tests reject incorrect state and cancel/expire without grants.
- Full regression: 74/74 tests passed. Existing browser regression passed 15 views, 11 portraits, five standby routes, drag behavior, simulated approval, and failover.
- Activated updated real local server; an unauthenticated spoofing attempt returned HTTP 401 and readiness remained true.
- Local direct read-only readiness benchmark: 90/90 successful responses over three 10-second stages at 1, 3, 5 requests/sec; observed p95 68 ms, 4.5 ms, 2.8 ms respectively. No unhealthy response, no external write, no deliberate overload. This does not establish maximum throughput or DDoS resistance.
- Seven direct live read-only access-control probes passed (HTTP 401/403), and readiness remained true. No protected content was collected.
- Preserve all approvals; no live provider grants or production network changes. This is a scoped local security assessment, not a full third-party penetration-test certification.
