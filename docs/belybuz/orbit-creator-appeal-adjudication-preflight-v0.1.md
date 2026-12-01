# ORBIT Creator appeal adjudication proposal preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a proposed outcome for an appeal after a reviewer snapshot reports a completed review. This is not adjudication and does not finalize, mutate, close or notify on an appeal.

## Preconditions
- Appeal remains review-in-progress, has the same assigned reviewer and a valid current deadline.
- Original decision is finalized and bound to appeal, creator, tenant, version and fingerprint.
- Reviewer identity, role, tenant and active authorization snapshot match.
- Review snapshot is completed, tied to the appeal/reviewer/tenant, and chronological.
- Evidence fingerprint set in the completed review exactly matches the proposal's bounded unique set.
- Proposal binds appeal, decision, creator, tenant, decision version, base-decision fingerprint, reviewer, review ID and proposal time.
- Outcome is one of uphold, overturn or remand; reason code is allowlisted.
- Rationale is represented by a fingerprint only.

## Output semantics
`preflightValid=true` only indicates that supplied metadata and snapshots satisfy this prototype's checks. It does **not** verify server authority or make a decision.

The result explicitly keeps `adjudicationAuthorized`, `adjudicationPerformed`, `decisionFinalized`, `decisionMutated`, `appealClosed`, `creatorNotified`, `paymentAuthorized` and `executionAllowed` false.

## Not implemented / blockers
- Authenticated server identity, persisted reviewer assignment and authorization.
- Independent conflict/recusal verification.
- Atomic state/version recheck and durable proposal ledger.
- Rationale storage/privacy review, creator notice and appeal timelines.
- Actual independent adjudication, decision finalization, notification, payment or execution.
- Tenant-isolation and end-to-end security/legal review.

No storage, route, network, AI, evidence access, disclosure, adjudication, mutation or deployment is included.
