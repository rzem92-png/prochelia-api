# Outbox dead-letter disposition preflight v0.1

Non-mutating review gate for a dead-letter candidate. It validates strict schemas, scope, attempt exhaustion (bounded), allowlisted failure/reason/disposition, chronological timestamps and payload fingerprint shape. Only two outcomes are candidates: retain for review or eligible for manual retry review.

This is NOT a durable dead-letter queue, acceptance, automatic retry, dispatch, or deletion. It does not authenticate record origin, verify fingerprint against payload, enforce reviewer authority/quorum, storage consistency, retention/legal hold, or perform mutation. Authorization failures remain retention-only. Integration requires an authorized reviewer quorum and separate transactional/idempotency gates.
