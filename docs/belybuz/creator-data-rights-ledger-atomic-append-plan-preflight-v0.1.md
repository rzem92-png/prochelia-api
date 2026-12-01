# BELYBUZ CB-007 — Atomic append plan preflight v0.1

## Scope
Pure validation of a proposed decision-ledger transaction plan. It checks a complete, ordered set of five intended operations against a supplied current version/sequence/hash snapshot and ensures every step carries the same transaction, tenant, decision, request, idempotency key, request fingerprint, outbox consumer, and outbox payload fingerprint.

## Required operation order
1. Compare-and-swap decision version.
2. Append decision event.
3. Update proposal state/version.
4. Insert idempotency record.
5. Insert outbox intent.

The preflight rejects missing, duplicated, reordered, cross-scope, cross-transaction, stale-version, wrong-sequence, predecessor-hash, chronology, mismatched outbox consumer/payload fingerprint, and malformed-step conditions.

## Explicit non-authorizations
A plan description is not proof of an actual transaction. This module does not verify database constraints, transaction isolation, rollback, authorization, live revocation, legal hold, cryptographic hash authenticity, persistence, CAS, append, proposal update, idempotency storage, outbox, side effects, or execution. All execution flags remain false. A real implementation must enforce the five operations atomically and prove rollback/concurrency behavior in the isolated database test suite before any staging integration.
