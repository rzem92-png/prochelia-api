# CB-007 Creator Data & Permissions Center — scoped review evidence access preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a metadata-only envelope requesting narrowly scoped evidence access for an assigned reviewer after a review-start request. No records are fetched, opened, disclosed, exported or modified.

## Checks
- request, identity, policy, assignment, reviewer and start snapshots remain bound
- tenant/subject/reviewer scope
- current verified identity and representative-authority metadata
- active policy and allowed-right/data-class allowlists
- prepared access envelope and exact request/assignment/start fingerprints
- class allowlist limited to ordinary/account/profile/content/transaction/derived; third-party, sensitive and security classes are excluded
- unique requested classes; record count and maximum bounded to inventory and 20 records
- access request/expiry bounded to start, assignment, identity, policy, reviewer and request windows
- five-minute maximum access window
- strict schemas, fingerprints, safe integers and hostile-input defenses

## Explicit limits
Snapshots are not independently authenticated. `accessGranted=false`, `evidenceRetrieved=false`, `evidenceDisclosed=false`, `reviewStarted=false`, `reviewCompleted=false`, `rightsDecisionMade=false`, `rightsFulfilled=false`, `dataExported=false`, `dataChanged=false`, `dataDeleted=false`, `auditWritten=false`, `notificationSent=false`, `executionAllowed=false`.

## Integration blockers
Authenticated data-layer ACL, actual inventory minimization, record-level filtering, special-category/third-party authorization, access logging, atomic consent/assignment recheck, secure evidence retrieval, UI and accessibility, privacy/legal review and end-to-end testing.

**Draft only; no route, DB, storage, deployment or Production write.**
