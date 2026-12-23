# RelayForge · Agentic Workflow Automation

![RelayForge workflow architecture — animated illustration](docs/media/relayforge-flow.svg)

**A local-first, n8n-inspired workflow platform with editable nodes, real human authorization, agent failover and durable execution evidence.** Built with Node.js, JavaScript, SQLite/PostgreSQL, LangGraph, LangChain and Apple Foundation Models. The product UI uses native web modules, SVG, CSS, and Figma-inspired motion.

### See it work

[![Human approval pause in the actual RelayForge editor — click for video](docs/media/workflow-preview.png)](docs/media/workflow-editor.webm)

- [Live running editor demo (video)](docs/media/workflow-editor.webm) — nodes added individually, a real local execution pauses for a human, then completes. Isolated test data; no external mail is sent in the video.
- [Inbox intelligence demo (video)](docs/media/inbox-intelligence.webm) — actual local app processing six synthetic scenarios with routing, review and quarantine.
- [Verified live Gmail results and limitations](docs/portfolio-evidence.md) — sanitized execution evidence from real provider calls, separate from simulations.

### Agent team · animated mission handoff

![RelayForge eleven-agent roster — captured mid-animation in the running application](docs/media/agent-mission.png)

Six lead roles and five standby routes, shown in the existing character-inspired animation. This is the private design illustration, not eleven independent AI models. The backend separately verifies worker-level primary/reserve failover through durable execution events.

### What is verified

| Capability | Evidence |
| --- | --- |
| Reusable workflow canvas | Editable nodes, directional connections, persisted versions and live execution status |
| Human-in-the-loop | Exact plain-text Gmail approval in the paired local owner browser; durable outbox and duplicate reservation protection |
| Gmail | Real provider acceptance for approved sends, separate reader grant, bounded pilot intake, duplicate prevention and correlated permanent-bounce detection |
| Agent orchestration | Worker-isolated primary/reserve recovery; local Apple model and deterministic test adapter |
| Inbox intelligence | LangGraph checkpoints, hybrid local vector retrieval, evidence gates, escalation and policy rollback |
| Validation | **108 automated tests passed**; latest live Gmail workflow completed all five nodes |

**Boundaries:** local working prototype, not a generally deployed production product. Slack and Sheets are connector implementations with live grants pending. Cloud Kubernetes/AWS configuration is not a live deployment. Learned vector embeddings, broader classification validation and sustained production reliability remain open. The permanent bounce feature distinguishes provider acceptance from confirmed delivery failure.

### Learn the architecture

[Inbox graph and operator guide](docs/mail-operations.md) · [Agent Builder](AGENT-BUILDER.md) · [Security and trust boundaries](SECURITY-HARDENING.md) · [Source layout and operating guide](GUIDE.md)

---

## Command Centre — detailed operating notes (historical checkpoints marked)

[Inbox Intelligence operator guide, architecture, pilot setup and test results](docs/mail-operations.md)

[Open the local Command Centre](http://127.0.0.1:4173/) · [Monitor](http://127.0.0.1:4173/#monitor) · [OAuth and review](LIVE.md) · [Operations](OPERATIONS.md)

The local Command Centre is the product. It retains Mission control, Workflow studio, execution history, the eleven-portrait roster, Mail operations, MCP registry, Intelligence lab, Improvement lab, Live monitor and Architecture. The original 1.0 release notes and earlier deployment reports describe previous builds.

## Local platform release

[Start, pair, upgrade and recover](OPERATIONS-1.3.md) · [Validation and limitations](VERIFICATION-1.3.md)

The existing Node.js coordinator serves the launcher and browser modules. SQLite or PostgreSQL stores revisions, execution snapshots, approvals, leases, credentials and effects. The default local SQLite profile now requires terminal approval for a browser. In the project folder run the exact pairing command displayed by your own browser. For a legacy workspace back up first and explicitly run `npm run schema:apply` before starting 1.3.

Connections checks provider state. Administration manages local roles and audit history. Operations summarizes persisted events and exposes cancellation and delivery records. Settings compares and releases revisions and previews bounded cleanup. A reservation that loses its acknowledgement goes to operator reconciliation. The deterministic test adapter demonstrates execution on Linux. A reserve worker still shares the same model provider.

Verification on this Mac covered 69 regression tests, both installed and isolated Chrome checks, 13 Linux VM tests, a 100-run local PostgreSQL load and a 40-run database recovery drill. At that historical checkpoint, live OAuth and provider writes were unverified; current Gmail results are documented above. Production traffic and multi-host deployment remain unverified.

## HTTP security hardening follow-up

[Security controls and residual STRIDE risk](SECURITY-HARDENING.md). 72/72 tests passed, isolated browser regressions passed, and the hardened local server was activated without altering saved runs or approvals.

## Historical 1.2 changes

[Create the Google and Slack OAuth apps and connect them locally](OAUTH.md). The original Mail operations view and Mission control both show per-provider setup, grant status and consent controls. VS Code tasks include Set up OAuth, Check OAuth status and Isolated OAuth regression. The setup helper imports only the expected settings into a private .env. No client secrets are collected in the editor. The terminal review gate remains mandatory.

The 1.2 baseline was 54 tests. All 58 tests passed, including a worker-backed sequence with three mocked provider receipts, state and PKCE validation, cancellation, expiry and safe settings import. No live accounts were connected and no live test writes were authorized. The workload, Apple and Linux results below are historical 1.1 evidence.

## Run and explore

Use Node 24 or newer. With dependencies installed, start the coordinator with `npm start`. For a clean source checkout install with `npm ci` first. Keep the paired workspace on loopback. Trust only local processes you control. Do not tunnel the operator console or commit the data directory, vault key or environment files.

- Run `npm run test:centre` for a disposable instance of the same UI and engine. Open the printed loopback URL. Two temporary workers deliberately fail primary **test** attempts. No .env, Apple executable, private database or live network tools are loaded. Stop the launcher to discard its database.
- In **Mission control**, select **Agent team**. Inspect the provider, instructions, primary and reserve, evidence and memory. Saving creates a new draft revision. Use the disposable instance to avoid changing the current draft. Run the saved graph and inspect the claims before approving the simulated result. The template never sends a provider message.
- In the normal Mac workspace, `npm run agent` compiles the Swift Foundation Models helper. Restart the workers after installing it. Availability depends on the Mac. Apple and deterministic test nodes require distinct capabilities. There is no implicit switch to synthetic answers when inference fails.
- The roster animation and connection preview illustrate the design. The execution trace and recorded routing table use stored events from workers. The five routes are Wanda / Doctor Strange, Stark / Shuri, Vision / Black Panther, Banner / Spider-Man and Thor / Captain America. Doctor Doom appears in the choreography. These are logical roles, not eleven separately trained models.

## How a workflow runs

The browser uses native JavaScript modules, CSS, SVG and the Web Animations API. The editor in `public/dag-ui.mjs` and server share `public/dag.mjs`. The Node HTTP coordinator in `src/server.mjs` snapshots each graph at admission. SQLite WAL stores local revisions, runs, schedules, leases and the action outbox. The optional pg adapter serializes transitions with transaction-scoped locks and elects a leader using database time. Remote workers use mutual TLS and a separate bearer credential.

1. Manual runs accept an optional Idempotency-Key. The editor reuses it on a failed submission while the same inputs remain pending. Webhooks require a key and a published revision. Schedules pin a revision and coalesce missed intervals. Manual keys are separate from webhook keys. Starting a fresh run or reloading the page can create another run.
2. Branches match priority or literal text in the latest output. Inactive branches are skipped. GitHub and npm read nodes have fixed origins. Read attempts are capped at three. The demo timeout and simulated effect nodes deliberately use fixtures.
3. The agent adapter in `src/models.mjs` receives selected upstream values and optional memory from up to four completed agent ancestors on the active path. The evidence builder keeps valid JSON under 4,800 bytes. Memory is run-scoped, reconstructed from stored outputs and separate from tool inputs. It is not a cross-run vector store. Input and output data can persist in run history. Keep secrets out of prompts, labels and workflow fields.
4. A primary error or expired 120-second lease permits one reserve claim by another compatible worker ID. A heartbeat cannot keep an AI attempt alive indefinitely. Late or mismatched results are rejected. Missing reserve capacity fails after a bounded wait. Distinct processes on a Mac can share the same underlying model outage.
5. An optional attachment adds the latest output to a Gmail or Slack body or a RAW Sheets cell. The destination remains fixed. Eligible immediate plain-text Gmail successors can be approved through the Human Approval node with exact payload review in the local owner browser. Other writes pause for a separate terminal decision with `npm run review -- RUN_ID`. The outbox checks the payload, binding and approval age, reserves the send durably, then contacts the provider. Ambiguous sends require manual reconciliation. There is no universal exactly-once delivery guarantee.
6. Improvement Lab evaluates a fixed catalogue of policy changes against development and holdout cases. Explicit promotion requires an eligible current candidate. Audit history and prior revisions survive rollback. No code rewriting or model training is performed. The incident classifier, MCP fixtures and distillation exercise are separate research features.

## OAuth and operator boundaries

See [LIVE.md](LIVE.md) for client registration and callback details. Use a unique 32-byte hex RELAY_VAULT_KEY in the private environment. OAuth grants are encrypted with AES-GCM. Google uses state and PKCE. Slack desktop PKCE uses a localhost callback and user scope. The bot option requires an approved HTTPS callback. Initial exchanges must return the requested scope. Each provider has one local connection. The original validation was mocked; separate live Gmail read/send grants are now verified locally.

| Action | Scope | After explicit account authorization |
|---|---|---|
| Gmail send | gmail.send | `npm run connect -- gmail` |
| Slack post | chat:write | `npm run connect -- slack` |
| Google Sheets append | spreadsheets | `npm run connect -- sheets` |

Google scopes use the https://www.googleapis.com/auth/ prefix. The spreadsheets scope covers accessible spreadsheets. Restrict the connected account accordingly. Approval of a simulated result cannot authorize a real write. Use a coordinated worker upgrade because completion requests now require worker identity and lease.

## Historical 1.1 verification on this Mac

| Check | Observed result |
|---|---|
| Baseline and final `npm test` | 47 passed before changes, 54 passed afterward. OAuth and writes used mocks. |
| `npm run test:browser` | Chrome used a disposable database, saved and ran the team, verified five reserve transitions, approval, one simulated effect, choreography and reset. |
| `npm run test:browser -- --read-only` | Port 4173 returned ready. Ten views opened with 11 visible roster portraits and five standby slots. Requires installed Chrome. |
| Database comparison | SQLite integrity OK. All six graph runs, one studio run, one saved revision and preferences compared equal to the backup. Four approvals stayed pending. |
| Apple Intelligence | Local helper returned the correct priority for a synthetic urgent ticket. No quality or availability guarantee. |
| Linux | Built and validated the Linux AMD64 image locally. Extracted its application files and compared src and public to the workspace. Three pipeline tests passed on Linux ARM64, Node 24.24.0, in a local VM with loopback networking. The test provider produced labelled deterministic strings. The AMD64 container entry point was not booted. |
| Local workload | 150 synthetic runs, concurrency 10, two coordinators, four workers. Zero failures or duplicate completions. Leadership recovered in 3.048 s. Submission p95 was 90 ms. |
| PostgreSQL | Disposable synchronous pair, test-driven promotion, 40/40 completions, zero missing, app resumed in 245 ms. |
| Kubernetes | Six rendered resources passed schema validation. No connected cluster or multi-host deployment. |

Repeat the bounded workload with `RUNS=150 CONCURRENCY=10 npm run local:load` and the separate database drill with `npm run db-drill`. Both require PostgreSQL tooling. The integration test restarts the coordinator while waiting for approval and verifies duplicate submission handling. These results describe local workloads, not production traffic.

## Release boundaries and recovery

The separate historical community checkout contains the earlier public lab and its own Git history. It is excluded from the application image. Its shared graph file was synchronized locally for the existing parity test. Keep that checkout alongside the main source for the legacy tests. The prior lab's HTTP smoke test passed, but the last browser approval check there timed out. It has not been republished or certified as the Command Centre. Future hosting requires review of the exact host, access controls, original public branding and data isolation. Keep private portraits and workflows local. No new cloud resources were provisioned.

The older 1.1 checkpoint is 7f67104. The 1.3 upgrade starts from 229863b and uses `.local/ops-path`. The path in `.local/latest-checkpoint` contains a source archive, Git bundles, SQLite online backups and baseline test output. Keep backups private and preserve the original vault key separately. Restore into a fresh directory and verify integrity before switching paths. Never overwrite a running database or mix its WAL files with an older backup.

For deployment preparation see [cluster operations](CLUSTER.md), [the offline AWS plan](AWS-LOCAL.md) and [the local guide](GUIDE.md). Pending work includes approved live OAuth acceptance, production identity and access controls, real host-failure drills, backup restoration on a target cluster and approved production traffic testing.

## Workflow draft assistant
Mission Control includes a local, rule-based draft assistant. It maps supported natural-language requests to approved graph templates without sending prompt text to a model or adding it to workflow parameters. Preview and apply produce an unsaved canvas; explicit save and normal run/approval controls still apply. Connector and repository drafts leave destinations missing until configured. This is a deterministic first step toward a model-backed copilot, not an unrestricted AI planner.
