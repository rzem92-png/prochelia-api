# ORBIT Appeal disposition audit record preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate the metadata envelope for a proposed audit record describing an approval-preflight event. The record must state **prepared / not executed / not authorized**, and must be bound to the exact proposal, request, recheck, decision, policy, legal-hold snapshot and two approval snapshots.

## Checks
- exact tenant, creator, appeal and request binding
- recheck and clear-hold snapshot reference
- distinct approval IDs, approver IDs and authorization fingerprints
- separate active audit-recorder snapshot
- allowlisted event type and reason/mode
- bounded event chronology and expiry
- predecessor fingerprint, record fingerprint, idempotency fingerprint shape and sequence
- strict schema rejects raw free-text/PII fields and hostile inputs

## Explicit limits
It does not verify the audit-chain predecessor, record fingerprint or idempotency ledger; write to an append-only store; verify authentication, approval authority or legal-hold truth; authorize disposition; delete/pseudonymize; pay; or execute.

## Integration blockers
Append-only durable storage, cryptographic record verification, atomic sequence/idempotency enforcement, authenticated recorder, privacy-reviewed schema, live approval/hold recheck, security and recovery tests remain required.
