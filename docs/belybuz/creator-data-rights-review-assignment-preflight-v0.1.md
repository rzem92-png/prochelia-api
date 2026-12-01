# CB-007 Creator Data & Permissions Center — human review assignment preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a metadata-only assignment of a pending individual data-rights request to an eligible reviewer. It does not start a review, decide a right, fulfil a request, disclose data, change or delete records, or notify the subject.

## Checks
- exact request/subject/tenant/actor/verifier and request-fingerprint binding
- identity verification and representative-authority metadata binding
- active policy/version/fingerprint and response deadline within policy window
- inventory-summary fingerprint and bounded record count
- assignment status, chronology and expiry
- assignment expiry bounded by request deadline, identity snapshot, policy snapshot and reviewer authorization
- active reviewer role, tenant, conflict-free snapshot and separation from subject/request actor/verifier
- reviewer authorization snapshot freshness (15 minutes) and maximum validity (8 hours)
- conflict fingerprint binds assignment and reviewer snapshot
- assignment duration <=24 hours
- strict plain-object schemas, fingerprints, safe integers and hostile-input defenses

## Explicit limits
Identity, policy, inventory, authorization and conflict snapshots are not independently authenticated. Assignment authority is not verified. No review starts or completes; no rights decision or fulfilment occurs; no data is exported, changed or deleted; no audit write or notification; `executionAllowed=false`.

## Integration blockers
Authenticated reviewer ACL and recusal workflow; authoritative conflict check; atomic assignment/reassignment; durable queue and deadline/extension logic; tenant isolation; privacy-safe immutable audit; human review UI and accessibility; end-to-end testing.

**Draft only; no route, DB, storage, deployment or Production write.**
