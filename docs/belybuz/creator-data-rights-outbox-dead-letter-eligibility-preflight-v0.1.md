# BELYBUZ CB-007 — Outbox dead-letter eligibility preflight v0.1

Pure, fail-closed eligibility gate for a proposed dead-letter review. It requires a failed outbox snapshot, exact tenant/event/consumer/outbox-fingerprint binding, a bound snapshot fingerprint, attempt count 1–8 with an eight-attempt policy, a retry deadline no longer than 24 hours from creation, valid chronology, and a request timestamp after the last attempt.

Candidate reasons are distinct: `attempts_exhausted` (8/8 retryable failures), `deadline_expired` (deadline reached before attempt exhaustion), or `permanent_failure` (explicit non-retryable code from a fixed allowlist). Manual review must remain required.

This preflight does **not** read or authenticate current storage, prove snapshot freshness, verify source or failure authenticity, approve a disposition, create a dead-letter record, cancel a retry, return payload content, dispatch, mutate, or execute. Integration requires an atomic status/version CAS, source authentication, durable attempt ledger, idempotency, operator/reviewer authorization, privacy/retention rules, race tests, and E2E.
