# ORBIT Disposition audit-packet preview preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate the metadata preview for a retention-disposition approval-quorum audit event before any audit write. The preview binds the proposal, request, appeal, creator, tenant, policy, decision, hold snapshot and approval fingerprints. It requires a separate allowlisted audit actor and bounded event chronology.

## Checks
- strict proposal/request/recheck/approval/scope/event shapes
- exact tenant, appeal, creator, request and fingerprint binding
- two distinct active role-separated approvals and separation from requester, hold verifier, data owner and creator
- clear-hold recheck snapshot still current and bounded
- allowlisted audit event type, mode, reason and audit actor role
- audit actor distinct from creator and all transaction actors
- positive event sequence; prior/event fingerprint formats
- event after approvals, not future; creation timestamp bounded relative to event
- no raw evidence, free text, or payload fields

## Limitations
Fingerprint shapes are validated but hashes are not recomputed. Event sequence/previous hash are not checked against an authoritative append-only ledger. Actor identity and authorization are not live verified.

## Explicit non-authorizations
`auditWriteAuthorized=false`, `auditWritten=false`, `dispositionAuthorized=false`, `deletionPerformed=false`, `pseudonymizationPerformed=false`, `paymentAuthorized=false`, `executionAllowed=false`.

No audit write, deletion, pseudonymization, payment, notification, or execution.
