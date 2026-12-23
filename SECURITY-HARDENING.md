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
