# RelayForge · Agentic Workflow Automation

![RelayForge workflow architecture — animated illustration](docs/media/relayforge-flow.svg)

**Build workflows that can pause for people, recover from worker failures, and record what actually happened.** RelayForge is a local-first automation platform, inspired by n8n, with an editable node graph and an execution engine that keeps provider writes behind authorization.

[System architecture](#system-architecture) · [Engineering review](docs/engineering-review.md) · [Run locally](#run-and-explore)

### The current workspace

![Actual RelayForge Workshop execution awaiting human authorization — isolated fixture](docs/media/workshop-approval.png)

[See the editable support-routing canvas](docs/media/workshop-editor.png).

The Workshop theme uses paper, ink, clay and olive to distinguish editing, authorization and execution states. These screenshots show the actual local application using a disposable database and synthetic data. The approval screenshot uses the deterministic-test adapter with forced primary-worker failures. Each node retains its configured agent portrait and title; the reserve executor is identified separately. It does not show eleven independent AI models or a live provider send. No provider connection is implied by a node's logo.

### See it work

[![Actual human approval pause in the current editor — click for video](docs/media/workflow-preview.png)](docs/media/workflow-editor.webm)

- [Editor execution recording](docs/media/workflow-editor.webm) — an isolated local workflow pauses for human authorization, then completes. Recorded with the current gradient-free Workshop UI.
- [Inbox intelligence recording](docs/media/inbox-intelligence.webm) — six synthetic scenarios exercise routing, review and quarantine.
- [Live Gmail evidence and limitations](docs/portfolio-evidence.md) — sanitized provider results, separate from simulations.
- [Historical public prototype release](RELEASE-1.md) — earlier ChatGPT-hosted lab, not the current local Command Centre.

### Agent team · animated mission handoff

The same eleven-character canvas supports the light Workshop and a pitch-black dark mode. Use the moon/sun control in any workspace header or the instance launcher; the browser remembers the selection.

| Light Workshop | Night Workshop |
| --- | --- |
| ![Light roster screenshot](docs/media/roster-light.png) | ![Night roster screenshot](docs/media/roster-dark.png) |

Both screenshots use an isolated fixture. Portraits, connections and illustrative choreography are retained in each mode. [Editable Figma theme board](https://www.figma.com/design/i9A7YGaYyhaxc94fwROtX9?node-id=11-231) (access subject to existing file permissions).


[![RelayForge eleven-agent roster — current light-mode animation capture](docs/media/agent-mission.png)](docs/media/agent-roster.webm)

[Watch the live theme switch and all eleven illustrative handoffs](docs/media/agent-roster.webm).

Six lead roles and five standby routes, shown in the existing character-inspired animation. This is the private design illustration, not eleven independent AI models. The backend separately verifies worker-level primary/reserve failover through durable execution events.

### Advanced incident review · recorded failover

![Actual ten-node branched workflow awaiting human approval](docs/media/advanced-workflow-execution.png)

This isolated, deterministic-test run starts with a synthetic incident, normalizes the ticket, branches into independent analysis and verification, merges the evidence, evaluates bounded recovery and policy, and pauses for human authorization. All five primary attempts were deliberately failed to exercise the five compatible standby routes. The simulation recorded one result after approval and made no external writes.

![Recorded primary and reserve identities for the five agent routes](docs/media/advanced-agent-evidence.png)

The agent evidence panel is populated from actual stored workflow events. It shows five deliberately attempted primary roles and five reserve completions, not ten independent LLMs. Doctor Doom remains a design concept, not an active worker. The separate live five-node Gmail run on the local Apple model completed via the standby worker and Gmail accepted the human-approved follow-up; provider acceptance remains distinct from recipient receipt.

The execution trace separates unconfirmed acceptance, confirmed receipt (direct authorized inbox evidence or audited operator acknowledgement), and correlated permanent bounces.

### What is verified

| Capability | Evidence |
| --- | --- |
| Reusable workflow canvas | Editable nodes, directional connections, persisted versions and live execution status |
| Human-in-the-loop | Exact plain-text Gmail approval in the paired local owner browser; durable outbox and duplicate reservation protection |
| Gmail | Real provider acceptance for approved sends, separate reader grant, bounded pilot intake, duplicate prevention and correlated permanent-bounce detection |
| Agent orchestration | Worker-isolated primary/reserve recovery; local Apple model and deterministic test adapter |
| Inbox intelligence | LangGraph checkpoints, hybrid local vector retrieval, evidence gates, escalation and policy rollback |
| Validation | **113 automated tests passed**; five-node live Gmail workflow verified; isolated browser checks cover all 16 views |

**Boundaries:** local working prototype, not a generally deployed production product. Slack and Sheets are connector implementations with live grants pending. Cloud Kubernetes/AWS configuration is not a live deployment. Learned vector embeddings, broader classification validation and sustained production reliability remain open. The permanent bounce feature distinguishes provider acceptance from confirmed delivery failure.

## Engineering decisions and review

[Provider reliability and delivery-evidence review](docs/engineering-review.md) documents the concrete defects, regression tests, design tradeoffs, and remaining validation work. RelayForge is developed with AI assistance; its functional claims are supported by tests and recorded executions, not authorship inference.

## Tech stack

Each technology is grouped by its actual role in RelayForge. The status column distinguishes locally verified functionality from experimental or deployment-ready configuration.

| Layer | Technologies | What they do | Status |
| --- | --- | --- | --- |
| **Frontend & design** | ![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white) ![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white) ![JavaScript / ESM](https://img.shields.io/badge/JavaScript%20%2F%20ESM-C5A72D?style=flat-square&logo=javascript&logoColor=white) ![SVG / Web Animations](https://img.shields.io/badge/SVG%20%2F%20Web%20Animations-225C68?style=flat-square) ![Figma](https://img.shields.io/badge/Figma-9B51A8?style=flat-square&logo=figma&logoColor=white) | Native browser UI, interactive workflow canvas, node configuration and agent motion. Figma concepts inform the design.<br>[public/](public/) · [design/](design/) | Implemented |
| **Backend & APIs** | ![Node.js 24+](https://img.shields.io/badge/Node.js%2024%2B-2D6533?style=flat-square&logo=nodedotjs&logoColor=white) ![REST / HTTP](https://img.shields.io/badge/REST%20%2F%20HTTP-225C68?style=flat-square) ![Webhooks](https://img.shields.io/badge/Webhooks-5941AE?style=flat-square) ![Zod](https://img.shields.io/badge/Zod-306998?style=flat-square&logo=zod&logoColor=white) | Coordinator, input validation, private API endpoints, event admission, scheduling and immutable workflow snapshots. Node.js child-process IPC delivers post-commit wakeup hints with periodic polling as fallback.<br>[server](src/server.mjs) · [versions](src/versions.mjs) | Implemented |
| **Workflow engine** | ![DAG](https://img.shields.io/badge/DAG-246E54?style=flat-square) ![Kahn topological sort](https://img.shields.io/badge/Kahn%20topological%20sort-246E54?style=flat-square) ![Worker queues / leases](https://img.shields.io/badge/Worker%20queues%20%2F%20leases-225C68?style=flat-square) ![Checkpoint / retry](https://img.shields.io/badge/Checkpoint%20%2F%20retry-225C68?style=flat-square) | Dependency ordering, conditional branches, durable execution state, primary/reserve failover, fenced lease revocation on supported local worker exit and bounded admission backpressure (429/503).<br>[DAG](public/dag.mjs) · [queue](src/queue.mjs) | Verified locally |
| **Runtime reliability** | ![Node.js IPC](https://img.shields.io/badge/Node.js%20IPC-2D6533?style=flat-square&logo=nodedotjs&logoColor=white) ![Lease fencing](https://img.shields.io/badge/Lease%20fencing-225C68?style=flat-square) ![Backpressure](https://img.shields.io/badge/Backpressure-225C68?style=flat-square) ![SQLite savepoints](https://img.shields.io/badge/SQLite%20savepoints-155B83?style=flat-square&logo=sqlite&logoColor=white) | Confirmed worker exit recovery, coalesced worker/coordinator wakeups, commit-before-acknowledgement, bounded capacity and retry guidance.<br>[worker wakeups](src/worker-wakeup.mjs) · [queue](src/queue.mjs) · [admission](src/admission.mjs) | Published · locally verified |
| **AI & orchestration** | ![Swift](https://img.shields.io/badge/Swift-B23E26?style=flat-square&logo=swift&logoColor=white) ![Apple Foundation Models](https://img.shields.io/badge/Apple%20Foundation%20Models-334155?style=flat-square&logo=apple&logoColor=white) ![LangGraph](https://img.shields.io/badge/LangGraph-146547?style=flat-square&logo=langgraph&logoColor=white) ![LangChain](https://img.shields.io/badge/LangChain-175D64?style=flat-square&logo=langchain&logoColor=white) | Local Apple inference adapter, LangGraph mail checkpoints, typed prompt / tool boundaries and agent collaboration.<br>[models](src/models.mjs) · [mail graph](src/mail-graph.mjs) · [native](native/) | Verified local prototypes |
| **Retrieval & AI evaluation** | ![RAG](https://img.shields.io/badge/RAG-225C68?style=flat-square) ![512D vector search](https://img.shields.io/badge/512D%20vector%20search-225C68?style=flat-square) ![RSI policy evaluation](https://img.shields.io/badge/RSI%20policy%20evaluation-5941AE?style=flat-square) ![Distillation experiment](https://img.shields.io/badge/Distillation%20experiment-5941AE?style=flat-square) | Scoped keyword/concept retrieval over approved local documents; citation checks, evaluated policy versions and rollback. Distillation is an educational classifier experiment; no learned embeddings or self-retraining.<br>[RAG](src/mail-intelligence.mjs) · [RSI](src/improvement.mjs) | Experimental · local |
| **Data & persistence** | ![SQLite / WAL](https://img.shields.io/badge/SQLite%20%2F%20WAL-155B83?style=flat-square&logo=sqlite&logoColor=white) ![PostgreSQL / pg](https://img.shields.io/badge/PostgreSQL%20%2F%20pg-336791?style=flat-square&logo=postgresql&logoColor=white) ![JSON](https://img.shields.io/badge/JSON-374151?style=flat-square&logo=json&logoColor=white) | Versioned runs, encrypted grants/cases, audit records, worker claims and outbox effects. SQLite WAL adds bounded SQLITE_BUSY retries, grouped admission commits and per-request savepoints; PostgreSQL transactions remain separate.<br>[database](src/database.mjs) · [admission batching](src/admission.mjs) · [mail store](src/mail-store.mjs) | Verified locally |
| **Integrations** | ![Gmail API](https://img.shields.io/badge/Gmail%20API-D14836?style=flat-square&logo=gmail&logoColor=white) ![OAuth 2.0 / PKCE](https://img.shields.io/badge/OAuth%202.0%20%2F%20PKCE-225C68?style=flat-square) ![Slack API](https://img.shields.io/badge/Slack%20API-4A154B?style=flat-square&logo=slack&logoColor=white) ![Google Sheets API](https://img.shields.io/badge/Google%20Sheets%20API-168B49?style=flat-square&logo=googlesheets&logoColor=white) ![GitHub API](https://img.shields.io/badge/GitHub%20API-24292F?style=flat-square&logo=github&logoColor=white) ![npm registry](https://img.shields.io/badge/npm%20registry-CB3837?style=flat-square&logo=npm&logoColor=white) ![MCP concepts](https://img.shields.io/badge/MCP%20concepts-334155?style=flat-square) | Google Gmail read/send connected and verified; Slack/Sheets adapters implemented but live grants not verified. Fixed-origin GitHub/npm read tools; MCP registry includes local/fixture adapters, not unrestricted remote tool access.<br>[providers](src/providers.mjs) · [OAuth](src/oauth.mjs) · [MCP/agent](public/core.mjs) | Mixed · explicit scope |
| **Security & reliability** | ![AES-256-GCM](https://img.shields.io/badge/AES-256-GCM-146547?style=flat-square) ![SHA-256 / Ed25519](https://img.shields.io/badge/SHA-256%20%2F%20Ed25519-146547?style=flat-square) ![RBAC / session pairing](https://img.shields.io/badge/RBAC%20%2F%20session%20pairing-146547?style=flat-square) ![Human approval / outbox](https://img.shields.io/badge/Human%20approval%20%2F%20outbox-146547?style=flat-square) ![mTLS](https://img.shields.io/badge/mTLS-225C68?style=flat-square) | Sealed grant storage, audit attestation, local owner pairing, exact-payload review, idempotency and reconciliation. Security controls tested locally; not a comprehensive production audit.<br>[security](SECURITY-HARDENING.md) · [outbox](src/outbox.mjs) · [approval](src/human-write.mjs) | Verified local controls |
| **Testing & observability** | ![Node test runner](https://img.shields.io/badge/Node%20test%20runner-2D6533?style=flat-square&logo=nodedotjs&logoColor=white) ![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=flat-square&logo=playwright&logoColor=white) ![Prometheus metrics](https://img.shields.io/badge/Prometheus%20metrics-E6522C?style=flat-square&logo=prometheus&logoColor=white) ![AJV](https://img.shields.io/badge/AJV-155B83?style=flat-square) | Automated unit, HTTP, integration, browser and recovery checks; authenticated Prometheus contention/capacity counters, bounded synthetic load and fault-injection harness; asynchronous CPU and memory probes.<br>[tests](test/) · [monitor](src/monitor.mjs) · [capacity harness](scripts/capacity.mjs) · [release verification](docs/reliability-release-2026-12-24.md) | 130 tests + 37 security probes passed locally |
| **Infrastructure & tooling** | ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white) ![Kubernetes](https://img.shields.io/badge/Kubernetes-326CE5?style=flat-square&logo=kubernetes&logoColor=white) ![AWS EKS / ECR](https://img.shields.io/badge/AWS%20EKS%20%2F%20ECR-D47C0C?style=flat-square&logo=amazonwebservices&logoColor=white) ![Git / GitHub](https://img.shields.io/badge/Git%20%2F%20GitHub-24292F?style=flat-square&logo=github&logoColor=white) ![VS Code](https://img.shields.io/badge/VS%20Code-007ACC?style=flat-square&logo=visualstudiocode&logoColor=white) | Container and cluster manifests, infrastructure plan, source control and editor tasks. AWS/Kubernetes configurations exist, but no live multi-host production deployment is claimed.<br>[deploy](deploy/) · [AWS](aws/) · [operations](CLUSTER.md) | Local tooling; cloud prepared |

## System architecture

![RelayForge full-stack architecture: UI, coordinator, execution, local AI, persistence, human authorization, external providers and planned cloud deployment](docs/media/system-architecture.svg)

**Green** indicates implemented or locally verified components; **amber/dashed** indicates published scalability changes measured only in local synthetic trials; **white/dashed** indicates prepared or unverified production infrastructure. External delivery requires explicit approval of the exact payload. SQLite is the live local mail database; PostgreSQL supports general workflow persistence but the email subsystem is SQLite-only today.

### Reliability and capacity update

[Engineering release summary and verification boundaries](docs/reliability-release-2026-12-24.md) · [Five-minute synthetic load trials](docs/five-minute-soaks.md) · [Worker recovery](docs/worker-recovery.md)

### Detailed Inbox Intelligence architecture (existing VS Code diagram)

![Existing inbox intelligence detailed architecture](docs/mail-architecture.svg)

[Editable Graphviz source](docs/mail-architecture.dot) · [Inbox operator guide](docs/mail-operations.md)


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

---

## Technology stack · visual overview

A visual index of the technologies behind RelayForge. The [detailed stack](#tech-stack) above explains their roles and verification status.

| Layer | Technology icons |
| :--- | :--- |
| **Interface & design** | ![HTML5, CSS3, JavaScript, SVG, Figma](https://skillicons.dev/icons?i=html,css,js,svg,figma&theme=light&perline=5) |
| **Runtime & storage** | ![Node.js, Swift, Apple, SQLite, PostgreSQL](https://skillicons.dev/icons?i=nodejs,swift,apple,sqlite,postgres&theme=light&perline=5) |
| **Integrations & development** | ![Gmail, npm, Git, GitHub, VS Code](https://skillicons.dev/icons?i=gmail,npm,git,github,vscode&theme=light&perline=5) |
| **AI, validation & observability** | ![LangGraph](https://img.shields.io/badge/LangGraph-146547?style=for-the-badge&logo=langgraph&logoColor=white) ![LangChain](https://img.shields.io/badge/LangChain-175D64?style=for-the-badge&logo=langchain&logoColor=white) ![Zod](https://img.shields.io/badge/Zod-306998?style=for-the-badge&logo=zod&logoColor=white) ![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge) ![Prometheus](https://img.shields.io/badge/Prometheus-E6522C?style=for-the-badge&logo=prometheus&logoColor=white) |
| **Reliability & performance** | ![Node.js IPC](https://img.shields.io/badge/Node.js%20IPC-2D6533?style=for-the-badge&logo=nodedotjs&logoColor=white) ![SQLite WAL batching](https://img.shields.io/badge/SQLite%20WAL%20batching-155B83?style=for-the-badge&logo=sqlite&logoColor=white) ![Lease fencing](https://img.shields.io/badge/Lease%20fencing-225C68?style=for-the-badge) ![Bounded admission](https://img.shields.io/badge/Bounded%20admission-225C68?style=for-the-badge) |
| **Infrastructure — prepared, not production-deployed** | ![Docker, Kubernetes, AWS](https://skillicons.dev/icons?i=docker,kubernetes,aws&theme=light&perline=5) |

**Design:** [Editable RelayForge Figma board](https://www.figma.com/design/i9A7YGaYyhaxc94fwROtX9?node-id=11-231) · Icon artwork: [Skill Icons](https://github.com/tandpfun/skill-icons) and [Shields.io](https://shields.io/).

## Licensing

RelayForge is source-visible, not distributed under an open-source license. Rights in the owner's original material are reserved; reuse, modification, redistribution and commercial use require prior written permission, except where applicable law, GitHub's terms or an existing license permit otherwise. See [LICENSE](LICENSE) for the scope and how to request a license. Third-party material retains its own terms.
