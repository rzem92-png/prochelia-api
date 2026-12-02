# CB-007 — Authority snapshot freshness preflight v0.1

**Draft / sandbox only. Metadata snapshot; NO-GO integration.**

## Purpose
Validate that one decision-maker or approver authority envelope is structurally scoped to a prepared rights decision and has recent authority/revocation observation metadata. This prototype does not authenticate the authority source, query IAM, verify a signature, check live revocation, accept an approval, finalize a decision, or fulfil rights.

## Scope contract
- Exact binding: request, subject, tenant, principal, decision, policy, resource, role, operation and scope fingerprint.
- Allowed roles: privacy_officer, legal_reviewer.
- Allowed authority snapshot sources: iam_authority_snapshot, legal_acl_snapshot; fixed source version v1.
- Decision-maker context: prepare_decision_proposal; principal and role must equal the prepared decision-maker.
- Approver context: privacy officer uses approve_decision_proposal; legal reviewer uses legal_review_decision_proposal; approver must differ from decision-maker.
- Principal separation from requester, subject, verifier and explicit excluded principals (reviewer/other conflicted actors).
- Status active, revocation not_revoked, delegation none, conflict-free snapshot.
- Authority observation and revocation observation ≤5 minutes old; issued/observed/revocation chronology; authority validity ≤8 hours and never beyond prepared decision expiry.
- Denial, erasure or legal review requires legal-review metadata and two approvals in the decision snapshot.
- Dense arrays, exact plain-object schemas, bounded IDs, safe integers, fingerprints, hostile proxy/accessor fail-closed handling.

## Output semantics
`authoritySnapshotValid=true` means only the metadata shape and bindings passed. Always:
- `authoritySourceVerified=false`
- `authorityAuthenticated=false`
- `revocationChecked=false`
- `decisionAuthorized=false`
- `approvalAccepted=false`
- `decisionFinalized=false`
- `rightsFulfilled=false`
- `executionAllowed=false`

## Integration blockers
Server-derived identity and tenant, signed/authoritative IAM or ACL response, live revocation query and sequence, durable role/quorum/recusal service, atomic decision ledger, privacy-safe audit, legal validation, tenant/IDOR tests, staging E2E and independent review.