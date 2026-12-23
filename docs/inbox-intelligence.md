# Inbox intelligence — milestone 1 (RelayForge)
 
Historical baseline. See [current mail operations](mail-operations.md) for subsequent changes.

```mermaid
flowchart LR
  I[Supplied ordered conversation] --> V[Bounded validation]
  V --> S[Untrusted-content and security checks]
  S -->|suspicious| Q[Security quarantine]
  S --> C[Classify latest inbound + context]
  C --> E[Extract literal grounded entities]
  E --> P[Calibrated deterministic priority 0–100]
  P --> R[Local department queue]
  C -->|optional| M[Local Apple Intelligence, compact JSON only]
  M -->|invalid or conflicting| H[Manual review]
  Q --> D[(SQLite unique message ID + digest + audited decision)]
  H --> D
  R --> D
```

## Run

Use Mail Operations → Inbox intelligence. Paste a supplied conversation and use a unique message ID, or run the 100-case synthetic benchmark; the optional model is local, read-only, and a disagreement or malformed response routes to manual review. The baseline urgency/security rules cannot be overridden by a model. The model has no Gmail or send tools.
 
`npm test` runs the regression suite. `node --test test/inbox-triage.test.mjs` runs the targeted tests.
 
## Data model
 
`inbox_triage(message_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, input_digest TEXT NOT NULL, result TEXT NOT NULL, created BIGINT NOT NULL)`. A transaction atomically stores the derived result and hashed audit event. Repeated IDs with identical normalized thread data reuse the result. Conflicting content is refused rather than overwritten. Only derived entities and classification are retained; raw email body is not persisted. Existing mail-send workflow and account grant remain unchanged.
 
## Scope, limitations, and next milestone
 
This is RelayForge's own workflow, not n8n software. The 100 synthetic fixtures exercise ten semantic categories/scenarios with ten companies each; the benchmark is a regression check, not real-world model accuracy. Human review is required when classification is unknown or model disagrees. No Gmail inbox access (existing grant is send-only), Gmail trigger/labels, attachment download, automated replies or scheduled follow-up are enabled. Read-only Gmail ingestion requires separately authorized OAuth access and a bounded mailbox pilot. Raw messages are untrusted; no email commands are executed. Do not grant modify/send powers to the classifier. For real deployment, use a distinct intake identity and verified Gmail permission, encrypted retention, rate-limited incremental retrieval, retry/replay and independently reviewed evaluation data.
