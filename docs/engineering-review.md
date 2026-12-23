# Engineering review: provider reliability and evidence

This review addresses concrete software behavior rather than trying to infer authorship from formatting or commit messages. RelayForge has been developed with AI assistance. That is distinct from whether its runtime behavior can be independently verified.

## Change 1: release unsuccessful Gmail responses

**File:** `src/mail-gmail.mjs` · **Regression:** `test/mail-gmail.test.mjs`

The Gmail reader retries bounded transient failures. It previously left unsuccessful HTTP response bodies unconsumed. A response stream can retain its underlying HTTP connection; retrying without explicitly releasing it can cause avoidable connection pressure. Cancel the stream rather than buffering arbitrary provider error content. The existing retry budget and no-replay rule for writes remain intact.

The test supplies two synthetic 503 response streams followed by a valid response. It asserts that both failed streams are cancelled, the third request succeeds, and no real provider is contacted.

## Change 2: fail closed on contradictory delivery metadata

**File:** `src/mail-delivery.mjs` · **Regression:** `test/mail-delivery.test.mjs`

A Gmail receipt establishes submission acceptance, not arrival at a mailbox. A permanent-delivery failure requires a correlated delivery-status notice. Previously the parser selected the first header value even if contradictory singleton headers were present. Reject duplicate From, Return-Path, Auto-Submitted and Content-Type on notices. Also reject ambiguous Message-ID, From, or To on the original sent message.

Tests verify that contradictory notices do not become a confirmed bounce, and ambiguous sent metadata stops verification before a candidate is fetched. This is defensive parsing, not a guarantee that every delivery-status notice is authentic or that no bounce means delivery succeeded.

## Remaining engineering work

- Validate the complete workflow against non-Gmail integrations with properly scoped test accounts.
- Measure throughput, memory use, and recovery on an actual multi-host deployment instead of extrapolating local fixtures.
- Evaluate the inbox classifier on representative, independently labeled data; record false positive and false negative rates.
- Validate backup restoration, authentication and permission separation on the intended production infrastructure.
- Keep the real execution history, mocked test evidence, and visual illustrations separate.

## Walkthrough for maintainers

Start with `public/dag.mjs` for graph validation and state transitions. Follow a human-approved Gmail action through `src/human-write.mjs` and `src/outbox.mjs`; then follow receipt reconciliation in `src/mail-delivery.mjs`. Explain why an unfamiliar or ambiguous provider outcome must not be retried automatically.

Run `node --test test/mail-gmail.test.mjs test/mail-delivery.test.mjs` to reproduce this review's focused checks. No personal correspondence or OAuth credentials are needed.
