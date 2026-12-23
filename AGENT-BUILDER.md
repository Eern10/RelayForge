# Agent Builder: local read-only version
Reference: https://docs.n8n.io/build-your-first-agent (preview feature, not a copy of n8n source).
This independently implemented first slice separates agent authoring from saved workflow execution:
- Named profiles, selected local model, bounded instructions and read-only evidence capability.
- Interactive single-turn preview with user-supplied synthetic evidence; no write tools, no network fetch, no automatic save, no persisted test messages.
- Owner-only library, optimistic revision checks and explicit publishing; up to 30 agents and 20 retained releases per agent. Publishing saves a local immutable revision, not a public service or scheduled action.
- Bounded preview calls, one concurrent request. Actual Apple Intelligence and deterministic test provider are distinguished; model output is not independently verified.
- Existing DAGs, approvals, runs, roster, failover, and local connection settings remain unchanged.

## Next slices, in dependency order
1. Implemented: select a published revision in Mission Control. The server checks exact instructions, provider, evidence capability and memory against its release. Saved runs keep their immutable graph snapshot. No automatic workflow updates.
2. Multi-turn test conversations with explicit memory bounds and reset; evidence citations and abstention checks.
3. Typed, allowlisted read-only tools with input validation, timeouts and response size caps; no model-generated arbitrary URL or write permission.
4. Implemented initial controlled agent evaluation: two fixed synthetic evidence/abstention checks, comparing a published baseline with a saved draft on the same provider. Promotion requires strictly improved score with no per-case regression, non-synthetic adapter, current revisions and explicit approval. This small lexical benchmark is not a general accuracy/security certification; representative held-out datasets remain a future step. Existing Improvement Lab still supports deterministic policy revisions and rollback.
5. Prompt-to-agent creation as a reviewable draft, real provider integrations after separate consent, then schedule/channel integration with existing approval policy.

The Figma Agent Builder page is a visual target; the original Mission Control frame remains untouched. Figma desktop may have local unsynced changes.

Motion: four color-coded lifecycle cards, actual evaluation pending state, restrained holographic hover treatment inspired by Playback 2026 (https://www.awwwards.com/sites/playback-2026), reduced-motion support, no invented scores. Figma page RSI Evaluation is locally editable; cloud sync may be pending.
