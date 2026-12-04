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


## Canonical transaction-plan binding hardening

- Recompute the SHA-256 fingerprint from the exact canonical transaction ID, request/idempotency fingerprints, planned/deadline timestamps and the three ordered operation descriptors.
- Reject a receipt whose planFingerprint does not match that recomputed plan digest, even if its public receipt digest is recomputed to match the forged value.
- Require the operation array to be the exact dense native three-element shape: no extra own keys, accessors, sparse indexes, custom prototype or non-writable length descriptor.
- Crypto unavailability fails closed.

This remains a pure structural candidate. The digest does not authenticate the issuer, prove a database commit, establish storage authority or permit retry/dispatch.


## Prototype-safe canonical serialization

All fingerprinted records and nested arrays are cloned from own data descriptors into null-prototype JSON containers before serialization. Inherited `Object.prototype.toJSON` and `Array.prototype.toJSON` hooks cannot change digest bytes. Accessors, sparse arrays, extra array keys, exotic prototypes, cycles and non-JSON values fail closed. This protects deterministic fingerprint computation; it does not authenticate the issuer or prove storage state.
