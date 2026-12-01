# BELYBUZ CB-007 — Ledger append envelope preflight v0.1

## Scope
Pure validation of a candidate rights-decision ledger append envelope against a supplied current snapshot. This does not write or append events and is not an authoritative cryptographic, authorization, persistence, or transaction check.

## Validations
- Strict plain-object schemas; no unknown keys, accessors, proxies, or malformed values.
- Exact tenant, decision, request, and purpose binding.
- Safe nonnegative timestamps; event timestamp cannot precede current snapshot or exceed the supplied clock.
- Next sequence number and previous-event hash link must match the supplied snapshot.
- Event type is allowlisted; identifiers and hash-shaped fields validated.

## Explicit non-authorizations
Hash authenticity is **not verified**; actor authentication, authority/revocation, uniqueness, legal hold, quorum, atomicity, storage, append, idempotency, outbox, side effects, finalization, fulfilment, payment, and execution are not performed or authorized. This module is a defensive envelope check only.

## Tests
Adversarial coverage for scope, chain linkage, sequence, chronology, malformed inputs, unknown fields, accessors/proxies, allowlist and hash-collision conditions.
