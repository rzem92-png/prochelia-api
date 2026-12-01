# Outbox Receipt Canonical Fingerprint Preflight v0.1

Pure sandbox integrity check for a receipt's canonical SHA-256 fingerprint.

## Canonical fields
A protocol-specific domain/version prefix (`prochelia-api:belybuz:receipt-canonical-fingerprint:v0.1`) is prepended before canonical JSON. Receipt ID, transaction ID, tenant, event, consumer, request fingerprint, idempotency fingerprint, plan fingerprint, outcome, recorded timestamp, commit/rollback markers and issuer ID are serialized in fixed key order and hashed.

## Controls
- Exact schema and canonical field list.
- Tenant/event/consumer/transaction/request/idempotency/plan binding.
- SHA-256 digest recomputation and comparison.
- Strict outcome/marker consistency.
- Unknown outcome fails closed.
- Descriptor-based input snapshots avoid invoking property getters, including Proxy `get` traps.
- Unsupported object shapes, descriptor traps and crypto failures fail closed.

## Non-claims
A matching digest proves only internal consistency of supplied fields, not source authenticity, signer identity, storage state, atomicity or real commit. No mutation, retry, dispatch or side effect occurs.
