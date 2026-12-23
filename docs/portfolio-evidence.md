# RelayForge — measured local evidence (23 December 2026)

This document intentionally omits real addresses, email body, attachments, receipt IDs, tokens and workspace identifiers. The evidence is from the owner-authorized local pilot, not mock provider responses or a public service.

| Scenario | Actual observed result |
| --- | --- |
| Five-node workflow: trigger → scoped Gmail intake → human authorization → Gmail send → local result | All five nodes completed; one Gmail provider effect; provider receipt recorded. |
| Single human authorization | In the paired local browser, one exact-payload decision authorized the immediate Gmail successor; no separate terminal approval on that run. |
| Duplicate event replay | One admitted event, four duplicate requests, exactly one Gmail provider effect. |
| Bad recipient | The first provider submission was accepted; a correlated permanent notice subsequently reported 550 5.1.1 recipient address not found. The execution history recorded the bounce and did not retry. |
| Inbox pilot | Three labeled real emails ingested; two quarantined, one manual review. Audit chain verified. This reveals room for classification-quality improvement. |
| Automated regression | 108 local automated tests passed before the live single-approval run; no production SLA claim. |

**Delivery honesty:** a Gmail acceptance receipt is not proof of delivery into the recipient's inbox. Only a correlated bounce establishes the documented failure; otherwise final delivery remains unverified.

The videos in this repository show real executions of the app with **synthetic/isolated data**, without exposing private accounts or contacting recipients. The animated README header is an architecture illustration, not a test result.
