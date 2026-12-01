# ORBIT Appeal disposition approval quorum preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validates the metadata for two distinct approval snapshots for a retention-disposition proposal. It is an additional governance gate, not an authorization service.

## Required bindings
- pending proposal: appeal/creator/tenant, decision and retention policy fingerprints, hold snapshot, request fingerprint, allowlisted disposition mode/reason
- separate, fresh clear-hold recheck bound to the proposal, request fingerprint and mode
- pending request with exact proposal, creator, tenant, requester, mode and reason
- two distinct approvers with different allowlisted roles (retention authorizer and privacy officer)
- approvers cannot be requester, hold verifier, data owner or creator
- both approvals are active, explicit approve, tenant-bound, fingerprint-bound and time-valid
- strict scope, bounded proposal/request/approval expiry and chronology

## Explicit limits
Authorization snapshots are claims, not independently authenticated or verified. The module does not query live policy, legal-hold registries or identity systems; perform atomic rechecks; authorize disposition; delete/pseudonymize; write audit; pay; or execute.

## Integration blockers
Identity/authenticity verification, persisted quorum ledger, revocation/race-safe atomic checks, policy/legal hold verification, append-only audit, operational review, recovery, privacy/security testing and approved workflow are required.
