# ORBIT Creator appeal retention/disposition preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Evaluate metadata for a proposed retention disposition of a closed appeal. It does not delete, pseudonymize, archive, mutate, or write audit data.

## Checks
- closed appeal, creator/tenant binding and decision fingerprint
- active retention policy and matching retention class/version/fingerprint
- minimum 30-day and policy-bounded maximum retention (maximum 10 years)
- only allowlisted disposition modes and reason codes
- current legal-hold snapshot, clear status, matching case/tenant, maximum one-hour freshness
- request binds case, creator, tenant, policy, version and fingerprints
- strict schemas and dense allowlist arrays

## Explicit limits
Legal hold and policy snapshots are not independently verified. `preflightValid=true` is only metadata validation. `dispositionAuthorized=false`, `deletionAllowed=false`, `pseudonymizationAllowed=false`, `dataDeleted=false`, `dataChanged=false` and `auditWritten=false` remain explicit.

## Integration blockers
Authenticated subject/tenant context, authoritative legal-hold registry, reviewed policy source, atomic recheck, retention/legal validation by jurisdiction, audit and data-erasure end-to-end verification.
