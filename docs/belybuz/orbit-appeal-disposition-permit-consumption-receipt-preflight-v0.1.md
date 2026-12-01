# ORBIT Single-use permit consumption receipt preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a metadata claim for a single-use retention-disposition permit consumption receipt and a prepared audit event. It does not consume a permit or execute the operation.

## Checks
- permit, tenant, creator, appeal, proposal and request binding
- one-use only, useCount=1, versioned consumed-state claim
- permit fingerprint, policy/decision/hold/quorum/idempotency and consumption fingerprints
- consumer authorization snapshot, role and tenant
- receipt and audit event binding to record fingerprint, sequence and chain fingerprint
- prepared/not executed/not started states
- bounded chronology and expiry
- strict schema and hostile-input defenses

## Explicit limits
Permit authority, actual consumption, idempotency, audit chain, receipt persistence and consumer authorization are not independently verified. No operation authorization, delete/pseudonymize, payment or execution occurs.

## Integration blockers
Atomic permit consumption, durable single-use ledger, live authorization and revocation recheck, idempotency storage, cryptographic audit chain, append-only receipt, concurrency/replay tests, privacy/legal review and recovery are required.
