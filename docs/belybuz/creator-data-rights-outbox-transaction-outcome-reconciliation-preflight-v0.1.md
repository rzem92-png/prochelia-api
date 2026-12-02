# Outbox Transaction Outcome Reconciliation Preflight v0.1

Pure, fail-closed sandbox validator for a proposed retry transaction outcome receipt.

## Hardening
- The operation plan array must be dense, exactly three indexed own data properties, with no extra keys and the native array prototype.
- Accessor indexes, sparse arrays, extra properties and nonstandard prototypes are rejected without invoking accessors.
- Receipt fingerprint is recomputed through the shared canonical receipt preflight; receipt ID and issuer ID are required, and digest mismatch blocks the candidate.

## Bound evidence
- Exact tenant/event/consumer scope and purpose.
- Transaction ID, request fingerprint and idempotency fingerprint.
- Three-operation plan in fixed order: CAS claim, unique retry insert, audit append.
- Strict receipt schema and bounded timestamps. The transaction plan deadline must be strictly after the plan timestamp and must remain within the five-minute bound.
- Canonical receipt fingerprint consistency, receipt identity, transaction scope and request/idempotency/plan binding.
- Committed and rolled-back markers must be mutually exclusive and consistent.
- Unknown or ambiguous outcome is blocked.
- Root, plan, receipt and operation snapshots use own-data descriptors; caller getters are never invoked.

## Explicit non-claims
Receipt authenticity, storage authority, atomicity, commit state and source trust are not verified. No storage read, write, mutation, retry, dispatch, payment or external side effect occurs. A structurally valid outcome with a consistent digest is only a candidate for later authoritative reconciliation; retry remains forbidden.
