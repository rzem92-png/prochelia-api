# CB-007 Creator Data & Permissions Center — evidence manifest preview preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a fingerprint-only preview manifest for a narrowly scoped review evidence-access envelope. The manifest contains no record identifiers, raw content or evidence payload; it is not retrieved or disclosed.

## Checks
- request, access, start, assignment, subject, tenant, reviewer and fingerprint binding
- access envelope remains prepared and within its expiry
- unique record fingerprints; class list exactly corresponds to the record count
- record count within requested/max access count and inventory bounds
- data classes restricted to the approved access envelope and safe review class allowlist
- no third-party, sensitive or security data classes
- unique classes count matches the manifest
- chronology and expiry bounded by access, start, assignment, identity, policy, reviewer and request snapshots
- strict schemas, fingerprints, safe integers and hostile-input defenses

## Explicit limits
Manifest fingerprints are not recomputed and no inventory is read. `manifestFingerprintValidated=false`, `recordsRetrieved=false`, `recordsDisclosed=false`, `accessGranted=false`, `reviewStarted=false`, `reviewCompleted=false`, `rightsDecisionMade=false`, `rightsFulfilled=false`, `dataExported=false`, `dataChanged=false`, `dataDeleted=false`, `auditWritten=false`, `notificationSent=false`, `executionAllowed=false`.

## Integration blockers
Authenticated data-layer ACL, actual inventory minimization, record-level filtering, special-category/third-party authorization, manifest hash verification, immutable access logs, atomic consent/assignment recheck, secure evidence retrieval, UI/accessibility, privacy/legal review and end-to-end testing.

**Draft only; no route, DB, storage, deployment or Production write.**
