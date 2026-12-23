# Inbox Intelligence | Operator guide

[Open Mail Operations](http://127.0.0.1:4173/#mail) · [Executable workflow](../src/mail-workflow.json) · [Workload report](mail-benchmark.json) · [Apple trace](mail-model.jsonl) · [Labelled cases](../test/mail-heldout.json)

The local Command Centre uses its original roster and workflow engine. Select the synthetic queue to rehearse with invented conversations. The Gmail queue requires its own read grant. A saved Gmail send grant cannot fetch mail. The local pilot has verified separate Gmail send and reader grants and ingested three real messages under RelayForge/Pilot. Two were quarantined and one required manual review; the audit chain verified. The outbound workflow has demonstrated provider acceptance, replay prevention and a correlated permanent bounce. This is not production readiness. Label writes, Slack and Sheets remain disabled.

## Start and recover

Use Node 24 or newer, npm, local SQLite and a paired owner browser. From the existing checkout, skip installation and startup on a healthy running instance. Keep the existing vault key. See [local setup](../README.md) for pairing.

```sh
npm ci
npm run backup
npm run schema:apply
npm start
```

On compatible Macs with Apple Intelligence enabled, build the tool-free Swift classifier with `npm run mail:model`, then run `npm run mail:probe` on synthetic inputs. A rules-only run does not call Apple. Linux model operation and distributed mail processing remain unverified. No cloud service is required for the synthetic path.

## Google pilot

1. Enable Gmail API in an unbilled test project. Configure the test user and a separate Web OAuth client with redirect URI `http://127.0.0.1:4175/oauth/callback`. Never replace the send client. Use `npm run oauth:setup` and choose `gmail_read` for a new install. The local reader client is already imported here.
2. In owner-only ignored .env keep GOOGLE_READ_CLIENT_ID, GOOGLE_READ_CLIENT_SECRET, RELAY_MAIL_ACCOUNT and RELAY_MAIL_LABEL_NAME=RelayForge/Pilot. Alternatively use RELAY_MAIL_LABEL with an exact user label ID instead of a name. Keep the test label limited to dedicated conversations. Retrieval includes other messages in each matched thread.
3. Run `npm run connect -- gmail_read` in a private interactive terminal. Type gmail_read and follow the one-time link within five minutes. Confirm only the dedicated account. Google's [read-only permission](https://developers.google.com/workspace/gmail/api/auth/scopes) covers all mail and attachments. RelayForge enforces the label boundary locally. The callback checks scope, profile and [label metadata](https://developers.google.com/workspace/gmail/api/guides/labels) before storing the grant. Missing or mismatched labels block setup. A failed local callback may still leave consent at Google.
4. Check `npm run oauth:status`. After successful setup restart the coordinator when idle. Select **Read one pilot page** only for an authorized pilot. Check the trace before continuing. Each page is bounded to five listed items and their [threads](https://developers.google.com/workspace/gmail/api/guides/threads). [History](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list) advances through persisted cursors. An expired cursor returns to a bounded label sync under Google's [sync protocol](https://developers.google.com/workspace/gmail/api/guides/sync). A blocked cursor needs owner review before unlocking. To stop, disable polling, disconnect with `npm run connect -- gmail_read disconnect` and review access at Google before revocation, since other grants may share the project.
5. For the owner-authorized pilot, configure RELAY_MAIL_POLL=enabled (one bounded page per 60 seconds while the server runs) and RELAY_MAIL_STAGE=review (human-reviewed reply staging only). Keep RELAY_MAIL_LABEL_WRITES unset; no automated external label changes are authorized. Mail Operations displays live intake and classification. Mission Control remains a general editable workflow canvas: add Gmail pilot intake, Human approval and Send Gmail with the node library, then connect them in order. Automatic drafting requires approved, relevant knowledge. The local workflow editor supports one explicit exact-payload approval for an immediate, plain-text Gmail successor to an unbranched Human Approval node; the existing reply-staging, attachment and other write paths retain separate terminal approval. To pause intake, unset RELAY_MAIL_POLL and restart when idle. No automatic sends.

## Control and data flow

![Mail architecture](mail-architecture.svg)

```mermaid
flowchart TD
  A[Label page or isolated fixture] --> B[Normalize ordered thread and inspect MIME]
  B --> C{Risk gate}
  C -->|unsafe| Q[Quarantine]
  C -->|outbound| F[Update SLA and reminders]
  C -->|inbound| D[Rules and optional Apple classification]
  D -->|unknown or conflict| M[Manual queue]
  D --> E[Scoped retrieval and evidence verification]
  E --> S[Score and route]
  S -->|missing or ambiguous| M
  S -->|verified| T[Extractive draft]
  T --> H{Owner interrupt}
  H -->|cancel| F
  H -->|synthetic approval| X[Local simulated receipt]
  H -->|live staging enabled| G[Existing DAG and terminal approval]
  G --> O[Reserved outbox effect]
  O -->|confirmed| F
  O -->|uncertain| U[Manual reconciliation]
  M --> F
  X --> F
  B -. checkpoints and events .-> J[(Scoped SQLite journal)]
  H -. review proof .-> J
  O -. receipt .-> J
```

The JS coordinator runs LangGraph in process to share transaction and approval boundaries. The [versioned graph](../src/mail-workflow.json) supplies conditional edges and node names. [The compiler](../src/mail-graph.mjs) maps them to trusted functions and persists state through MailSaver. Restart resumes from checkpoints. Approval and receipt are interrupt points. The existing DAG uses Kahn's topological sort, releasing a node as its prerequisite count reaches zero and rejecting cycles if nodes remain. The graph handles resumable conversation decisions while the DAG retains external effects and worker failover.

Validate an exported copy from the project root with the command below, replacing the final path with the candidate. The loader accepts the exact shipped object including key order. Keep the trusted file in place during validation. Import by placing a validated copy at src/mail-workflow.json and restarting. Changes to topology require code review and tests. This is RelayForge's native format.

```sh
node --input-type=module -e "import {validateExport} from './src/mail-graph.mjs';import {readFileSync} from 'node:fs';console.log(validateExport(JSON.parse(readFileSync(process.argv[1],'utf8'))).version)" src/mail-workflow.json
```

## Decisions and trust boundaries

- [Triage](../src/inbox-triage.mjs) extracts source-backed fields and scores urgency and business impact. [LangChain](../src/mail-intelligence.mjs) uses versioned prompts, typed classification and reply schemas. The model sees untrusted text and has no credentials or tools. Deterministic controls decide urgency, routing and permissions. Drafts use a fixed acknowledgement, context and one verified quotation. Humans must check relevance and recipient. The pilot replies with text only. Original attachment workflows remain available separately.
- Approve only public-safe guidance for indexing. The local loader splits up to 8,000 characters into at most 24 chunks of 480 characters. Knowledge records include document version, hashes, timestamps, scope, source and normalized 512-dimensional concept and term vectors. Search scans scoped records with department and thread filters. Score combines 75% cosine similarity and 25% capped term overlap. Require shared terms or concepts and score at least 0.31. Deduplicate the top three hits and require one verified source to draft. Reindex or delete outdated evidence. No attachment or automatic inbox indexing. Limited synonyms, hash collisions and a bounded scan restrict recall. SQLite avoids a second service. Learned embeddings, pgvector and production scale remain pending.
- The [Gmail adapter](../src/mail-gmail.mjs) bounds thread and plain text processing. HTML-only and suspicious messages require isolation. Up to four bounded PNG, JPEG or PDF [attachments](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments) are eligible for metadata, signature and digest checks in a restricted child process. The 512 KiB limit and scanner cannot prove a file safe. No OCR, archive unpacking or active document execution. Pattern filters can miss novel attacks.
- Internal queues track unanswered cases, approaching deadlines at 80% and overdue work. Critical, high, medium and low targets are 30, 120, 480 and 1,440 minutes. New replies supersede stale drafts and reminders. Daily summaries and complaint groupings stay local. Review feedback in Improvement Lab. A bounded billing policy can recognize Spanish terms such as factura. Evaluation, approval, version pins and rollback apply. This changes policy without retraining or rewriting source.

## Storage, failure and rollback

[Additive schema](../src/mail-store.mjs) creates mail_items(scope,kind,item,stamp,value) keyed by the first three columns, indexed by scope, kind and stamp. Kinds cover cases with messages, attachment metadata and reviews, thread heads, cursors, knowledge vectors, checkpoints, feedback and action reservations. Scope binds workspace and account. AES-256-GCM protects serialized values with a derived key and authenticated record identity. mail_chain(scope,seq,stamp,actor,action,ref,proof) uses a scoped sequence and chained HMAC. Verify audit after recovery. There is no external anchor against full rollback or key compromise. Metadata, the original DAG database, staged action payloads and backups remain sensitive. Protect local files and the vault key separately. Owner retention processes eligible closed records in bounded batches and retains deduplication markers. It does not erase backups or provider data.

Read retries are bounded for network faults, 429 and server errors. Correct credentials for 401/403. Inspect dead letters, fix the cause and use the case retry control. Never retry quarantined content as trusted input. Idempotency binds scoped message processing, current thread head and exact action proof. The live path rechecks evidence and the current thread. Only a separately authorized operator may use `npm run review -- RUN_ID` for the exact staged action. If the process dies after reservation, reconcile the provider receipt before confirming or abandoning. Never automatically repeat an uncertain send. No universal exactly-once guarantee.

Before a rollback disable intake and staging, preserve the current database and reconcile outstanding effects. Use `npm run restore -- .local/backups/SNAPSHOT.sqlite .local/check.sqlite` with an unused destination. Verify the quarantined copy, original key, counts and audit before any operator-controlled switch. Roll back policies in Improvement Lab. Revert code on a separate branch if needed. Never reset the live database to replay messages. PostgreSQL support for existing workflows remains separate. This mail pilot is local SQLite only.

## Evidence and limits

Run `npm test`, `npm run test:browser`, `npm run mail:bench` and `npm run mail:demo`. The last two use synthetic input. Chrome and Playwright video support are required for the recording in .local/mail-video/six-cases.webm. The installed read-only browser check used `RF_APPROVE_CHECK=1 npm run test:browser -- --read-only`.

| Case | Observed outcome |
|---|---|
| Repeated unresolved payment | 100, Finance, empathetic cited draft |
| Polite outage warning | 90, Engineering, Finance and escalation |
| Data theft instruction | Quarantined before tool access |
| Duplicate | One decision and one approved mock effect |
| Changed request | Login issue superseded the old draft |
| Executable | Quarantined without execution |

Baseline 91 tests. Extended suite 102 passed. Chrome verified 16 views, 11 portraits, five standby routes and four drags. Isolated execution exercised all five failovers. The [report](mail-benchmark.json) contains per-class precision, recall and confusion matrix. Rules classified 101/122 correctly with 20 abstentions and one incident classified as support. The in-project dataset lacks independent external validation. Twelve retrieval probes scored 1.0 precision and recall, with no unsupported excerpt in the quotation check. This small sample cannot establish general factuality. The real Apple probe agreed once and abstained through disagreement twice.

Eight concurrent synthetic inputs at a time completed 1,000 cases in 4.246 seconds, 235.52/s, p50 34.03 ms, p95 52.46 ms. The crash drill resumed in 26.07 ms. Across 51 replays there were zero lost or duplicate decisions. Outcomes were 229 review, 643 manual review and 128 quarantined. The workload includes graph and retrieval, excludes Apple inference, provider latency and human response time. Validate reviewer capacity, real pilot quality, isolation, provider quotas and sustained load before claiming 1,000 live messages per day. No public deployment or paid infrastructure was used.

### Editable workflow approval

The Human Approval card displays the exact outgoing Gmail recipient, subject and body when the immediate Gmail successor is eligible. The local owner authorizes that specific message; the server validates the run, edge, payload and current provider binding before the durable outbox dispatches once. A generic old approval never grants a send retroactively. An already paused eligible Gmail run may be explicitly reviewed in the browser without re-running it. Attachments, branching, stale reviews and other connectors remain separately gated. No live send was performed by the regression tests.
