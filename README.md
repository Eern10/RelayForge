# RelayForge Studio // Version 10 (1.1.0)

[1.0 release and verification](RELEASE-1.md) · [Open the public workflow lab](https://relayforge-flow-lab.ornatedingo32.chatgpt.site/)

A web-first automation platform prototype, separate from UtterDraft. Design inspiration: node-based workflow platforms, not n8n source code.

## Local AWS setup

See [AWS setup and current limits](AWS-LOCAL.md) for the local registry, VS Code tasks, EKS and ECR configuration, and test results. [Open the local dashboard](http://relayforge.localhost:4173/#monitor).

## Live operations

Open [Live monitor](http://127.0.0.1:4173/#monitor). See [0.8 operations and verification](OPERATIONS.md) for the CloudNativePG profile, active checks, Prometheus setup and local failover results.

## Multi-host deployment

Read [the cluster runbook](CLUSTER.md) and [the load and failure test report](LOAD-REPORT.md). The local default retains your SQLite data. Set RELAY_PG_URL for shared PostgreSQL.

## Live actions

Start with [the 0.6 setup and operations guide](LIVE.md) for OAuth, Gmail, Slack, Sheets, review and distributed workers. Earlier milestone notes describe historical behavior.

## Run
Node.js 24+. From the VS Code terminal:
```sh
npm ci
npm test
npm start
```
Open **http://127.0.0.1:4173**. The demo runs offline. Live nodes contact GitHub and npm or run a local Apple model. See the v0.5 guide below.

## Architecture
The HTTP coordinator stores runs, schedules and snapshots in SQLite. Two separate workers handle live tasks by default. The original research studio retains its simulated local engine.
Individual state, attempt logs and effects are persisted transactionally. On restarting, the worker resumes queued runs from the persisted cursor. The research studio uses an editable sequence. The Workflow builder uses a separate directed acyclic graph.

## Requested research features
| Feature | Implemented in 0.2 | Production gap |
|---|---|---|
| Workflow recovery | Snapshot graph; retry, pause, explicit repair | Durable distributed leases, dead-letter queue and real connector outbox |
| Agentic AI | Typed demo agent roles | Model-powered task planning |
| Bot internet / agent-to-agent | Internal validated message envelope | Interoperable authenticated A2A transport |
| MCP | Local read-only JSON-RPC tools/list and tools/call demo | Full MCP transport/auth; remote service discovery |
| Inference | Deterministic classifier | LLM/model server and tracked evaluations |
| Hallucination reduction | Evidence-linked decision or abstain | RAG over verified documents and adversarial tests |
| Interpretability | Decision trace, tool payload and source IDs | Rich model explanations and telemetry |
| RSI | Fixed candidate policy, regression gate, explicit approval | Validated offline improvement pipeline with versioned rollback |
| Distillation | Small logistic student trained on synthetic soft labels | Real teacher outputs, dataset governance, larger model training |
| Benchmark | Actual fixture accuracy, abstentions and latency | Representative holdouts, reliability/cost and integration benchmarks |

No autonomous source rewriting, new privileges or unapproved actions. No universal exactly-once claim: this demo atomically records simulated effects locally; external systems need idempotency or reconciliation. The full system is **not production-ready**. Figma live authoring was blocked by the Starter-plan quota; see design/import.js for editable Figma Desktop import source.

## Source map
- public/core.mjs – pure workflow, evidence, agent messages, evaluation and toy distillation.
- src/server.mjs – API, SQLite and worker.
- public/index.html, style.css, app.mjs – responsive web UI.
- test/core.test.mjs – regression tests.
- design/import.js – Figma Desktop import payload, not yet run in the live file.

## RelayForge development roadmap — course-informed
The user supplied a complete 12-hour n8n course transcript plus six modules. Reference: https://youtu.be/7_PeuTsx7UM (Michele Torti). This is an independent implementation rather than a copy of n8n source code.

1. Foundations: editable DAG, conditional paths, triggers, outputs, debugging and versioned workflow snapshots.
2. Automation logic and APIs: actual webhook and schedule triggers, HTTP request node with validated destinations and credential separation, expression mapper, per-node testing and retry budgets.
3. AI agents: model inference, structured outputs, tools and memory; named agent roles.
4. Agent frameworks: sequential chains, branching and merging, routing and bounded feedback loops.
5. Agent templates: grounded support, invoice review, human approval, memory, research, voice, and delegated workflow tasks.
6. Workflow templates: onboarding, content generation, call analysis and other consent-based business automation.

### Branching builder (0.3 milestone)
The new Workflow builder tab uses a separate persisted graph and run history. The original linear research studio remains available. Drag node cards, select a node to edit or create outgoing edges, save a validated acyclic graph, and run the urgent/standard admissions simulation. Per-node execution states, conditional routing, joins, bounded timeout retry, explicit approval, and single local effect are persisted in SQLite. A blocked branch is skipped; merge waits for terminal predecessors. The API and agent nodes are still simulated; no external network calls or production credentials are used. Agent aliases are informal character-inspired codenames only; no affiliation or endorsement.

### Workflow builder 0.4

- Select a Condition to choose which priority follows TRUE. The default is urgent. Rename the downstream labels if you reverse the lanes.
- Set the event priority and timeout in the run bar. **Test through this node** evaluates the current draft in memory, including upstream dependencies, and stops at human approval. The trace shows why a target was skipped or remains pending.
- **Save workflow** creates a version when the graph changes. The history picker lists the newest 50 versions. **Load as draft** followed by Save restores an earlier graph as a new version. Saving via POST /api/dag/graph now requires the current numeric version as the base field, available from GET /api/dag.
- **Publish** connects the saved version to the local admissions webhook. Draft edits and restores do not change the live version. **Disable webhook** stops new deliveries. Publication survives restarts.
- Try this after publishing, changing the event key for each new admission.

```sh
curl http://127.0.0.1:4173/hooks/admissions -H 'Content-Type: application/json' -H 'Idempotency-Key: admission-001' -d '{"priority":"urgent"}'
```

Priority accepts urgent or standard. Optional timeout is boolean and defaults to false. A new delivery returns HTTP 201 with the run ID. Replays with the same key and input return HTTP 200 and the original ID across versions. A conflicting input is rejected. Keys persist for the lifetime of the database. Use the builder history to inspect and approve the run.

Keep this single-user prototype on loopback. Any local client can call the API. There is no user authentication, automatic cleanup of versions or delivery keys, or unattended write authorization. Keep secrets out of workflows.

## v0.5 live workflows

See [the setup and worker guide](GUIDE.md) for the repository monitor, schedules, Keychain, Apple Intelligence and distributed workers.

### Named agent resilience and bounded policy improvement

AI Agent nodes support five primary/reserve routes (Wanda → Doctor Strange, Stark → Shuri, Vision → Black Panther, Banner → Spider-Man, Thor → Captain America). A failed or expired primary attempt can transfer to a different compatible worker. One reserve attempt is allowed; stale completions are fenced and unavailable capacity fails rather than falsely succeeding. The roles are logical prompt identities using the existing scoped Apple Intelligence adapter, not independent foundation models. A common model outage can affect both. External writes remain separately reviewed and are never retried through this agent route.

The Improvement Lab now discovers bounded incident-rule candidates from a synthetic development set, gates promotion against a separate fixed evaluation set, and stores immutable revisions and audit history. Promotion and rollback require explicit operator action. Existing research runs retain their original policy and rule snapshot. This is controlled rule-policy improvement, not LLM retraining or arbitrary self-modifying code. The illustrative eleven-agent choreography remains separate from recorded worker claims.
