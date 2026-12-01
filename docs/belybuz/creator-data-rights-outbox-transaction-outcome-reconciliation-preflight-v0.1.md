# Outbox Transaction Outcome Reconciliation Preflight v0.1

Pure, fail-closed sandbox validator for a proposed retry transaction outcome receipt.

## Bound evidence
- Exact tenant/event/consumer scope and purpose.
- Transaction ID, request fingerprint and idempotency fingerprint.
- Three-operation plan in fixed order: CAS claim, unique retry insert, audit append.
- Strict receipt schema and bounded timestamps. The transaction plan deadline must be strictly after the plan timestamp and must remain within the five-minute bound.
- Committed and rolled-back markers must be mutually exclusive and consistent.
- Unknown or ambiguous outcome is blocked.

## Explicit non-claims
Receipt authenticity, storage authority, atomicity, commit state and source trust are not verified. No storage read, write, mutation, retry, dispatch, payment or external side effect occurs. A structurally valid outcome is only a candidate for later authoritative reconciliation; retry remains forbidden.
