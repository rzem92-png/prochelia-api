# CB-007 Creator Data & Permissions Center — non-binding review recommendation preflight v0.2

**Status: isolated pure preflight prototype. Draft / NO-GO integration.**

## Scope
Validate a short-lived, metadata-only recommendation proposal against the exact creator request, verified identity snapshot, policy, reviewer assignment, reviewer authorization, prepared review-start/access envelope, evidence manifest and completed review snapshot. This is not a legal determination or an executable decision.

## Recommendation vocabulary
Only five non-binding proposal codes are accepted:
- `recommend_fulfil`
- `recommend_partial_fulfil`
- `recommend_clarification`
- `recommend_legal_review`
- `recommend_recheck_scope`

A denial or "not applicable" recommendation is intentionally not accepted in this prototype. Recommendation/reason compatibility is allowlisted; the proposal is not a substitute for a human/legal decision.

## Validation
- Strict plain-object schemas, no extra fields/accessors/proxies, bounded arrays and safe values.
- Request, identity, policy, assignment, reviewer, start, access, manifest, completed review and proposal bind to creator, tenant, reviewer, request ID, right type, version and fingerprints.
- Representative requests require a verified representative-authority snapshot.
- Reviewer freshness, authorization, conflict attestation and separation from subject/request actor/verifier are rechecked.
- Evidence fingerprints must be unique and belong to the preview manifest; no raw identifiers, text, evidence or payload are accepted.
- Record classes and counts remain within the prepared access envelope and safe class allowlist.
- Chronology and expiry are bounded across request, identity, policy, assignment, reviewer, start, access, manifest, review and proposal.
- Proposed recommendation and reason codes must match the completed review snapshot.

## Output / explicit non-authorizations
Returns only proposal ID, recommendation code and reason code. It does not verify the reviewer or fingerprints against authoritative sources and reports:
`reviewerVerified=false`, `decisionMade=false`, `decisionFinalized=false`, `rightsFulfilled=false`, `dataExported=false`, `dataChanged=false`, `dataDeleted=false`, `auditWritten=false`, `notificationSent=false`, `paymentAuthorized=false`, `executionAllowed=false`.

## Integration blockers
Authenticated tenant/ownership ACL, live consent and identity rechecks, authoritative reviewer permissions/conflict checks, actual evidence access controls and hash recomputation, immutable audit append, independent human decision, legal review for exceptions, notification safety, UI/accessibility, retention/deletion, and end-to-end testing.

**Draft only. No route, D1, storage, deployment or Production write.**
