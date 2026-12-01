# CB-007 Creator Data & Permissions Center — rights decision proposal preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a prepared rights-decision proposal against a claimed completed review, recommendation and independent-approval snapshots. This is not a final decision, rights fulfilment or execution authorization.

## Checks
- request, proposal, review, assignment, subject, tenant, reviewer and policy bindings
- decision outcome and reason-code allowlists
- recommendation consistency or explicitly coded disagreement
- rationale, evidence and decision fingerprints only; no free text
- prepared decision status and bounded proposal/decision expiry
- decision-maker separation from reviewer/request actor/subject
- active independent approver snapshots with current tenant, role, conflict status, authorization freshness and expiry
- single approval for non-erasure; two distinct approvers with distinct roles for erasure
- strict schemas, safe integers, fingerprints and hostile-input defenses

## Explicit limits
Approvals are not independently authenticated and decision authority is not verified. `approvalsVerified=false`, `decisionAuthorized=false`, `decisionFinalized=false`, `rightsFulfilled=false`, `dataExported=false`, `dataChanged=false`, `dataDeleted=false`, `auditWritten=false`, `notificationSent=false`, `paymentAuthorized=false`, `executionAllowed=false`.

## Integration blockers
Authenticated reviewer/approver ACL, real quorum service, independent conflict/recusal checks, durable atomic decision ledger, rights-specific fulfilment workflows, legal-hold/retention safeguards, notice/audit, privacy/accessibility, tenant isolation and end-to-end testing.

**Draft only; no route, DB, storage, deployment or Production write.**
