# ORBIT tool-request intake preflight v0.1

Pure request-submission preflight for the CB-004 Tool Request Inbox. It binds creator/tenant/purpose, validates bounded normalized text and context labels/constraints, input mode, reuse consent, idempotency key/fingerprint, supplied authentication/revocation snapshot, and a supplied 24-hour quota snapshot with a capped limit and cooldown.

Request text and voice transcripts remain untrusted. No directive is accepted as an agent instruction. Same-key/same-fingerprint is only a replay candidate; same-key/different-fingerprint or wrong-scope records block. Absence of an idempotency record is not verified by this helper.

No storage lookup, quota reservation, persistence, agent invocation, code build, tool execution, deployment or side effect. A valid result is only `request_submission_candidate`. Integration requires server-trusted auth/quota/record reads, atomic reservation and idempotency, rate-limit enforcement, retention, withdrawal/revocation and tenant isolation tests.
