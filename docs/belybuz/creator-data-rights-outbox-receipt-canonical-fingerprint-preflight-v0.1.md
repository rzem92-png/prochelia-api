# Outbox Receipt Canonical Fingerprint Preflight v0.1

Pure sandbox integrity check for a receipt's canonical SHA-256 fingerprint.

## Canonical fields
A protocol-specific domain/version prefix (`prochelia-api:belybuz:receipt-canonical-fingerprint:v0.1`) is prepended before the canonical JSON. Receipt ID, transaction ID, tenant, event, consumer, request fingerprint, idempotency fingerprint, plan fingerprint, outcome, recorded timestamp, commit/rollback markers and issuer ID are serialized in a fixed key order and hashed.

## Controls
- Exact schema and canonical field list.
- Tenant/event/consumer/transaction/request/idempotency/plan binding.
- SHA-256 digest recomputation and comparison.
- Strict outcome/marker consistency.
- Unknown outcome fails closed.
- Timestamp sanity and hostile-object safety.

## Non-claims
A matching digest proves only internal consistency of the supplied fields, not source authenticity, signer identity, storage state, atomicity or real commit. Request and idempotency fingerprints are bound in expected context but are not independently part of this receipt format. No mutation, retry, dispatch or side effect occurs.
