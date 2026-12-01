# CB-007 Creator Data & Permissions Center — review-start preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a bounded start-request envelope for a reviewer assigned to a pending data-rights request. The module does not begin a review or perform any rights fulfilment.

## Checks
- request, subject, tenant, actor, verifier and purpose binding
- identity verification and representative-authority snapshot
- active policy, allowed right, data-class allowlist and response deadline
- active assignment and reviewer authorization/conflict snapshots
- assignment/identity/policy/reviewer freshness recheck
- start request fingerprint bindings
- chronology and five-minute start-request expiry
- start request bounded by request, assignment, identity, policy and reviewer windows
- sequential attempts, maximum three
- strict plain-object schemas, fingerprints, safe integers and hostile-input defenses

## Explicit limits
Snapshots are not independently authenticated and assignment authority is not verified. `reviewStartAuthorized=false`, `reviewStarted=false`, `reviewCompleted=false`, `rightsDecisionMade=false`, `rightsFulfilled=false`, `dataExported=false`, `dataChanged=false`, `dataDeleted=false`, `auditWritten=false`, `notificationSent=false`, `executionAllowed=false`.

## Integration blockers
Authenticated reviewer ACL, atomic assignment/revocation recheck, durable request idempotency, secure evidence/inventory access, review UI, audit trail, deadline/extension rules, privacy/accessibility and end-to-end testing.

**Draft only; no route, DB, storage, deployment or Production write.**
