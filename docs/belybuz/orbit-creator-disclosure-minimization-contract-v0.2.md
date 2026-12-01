# ORBIT Creator Disclosure Minimization — Preflight Contract v0.2

**Status:** Draft / pure preflight only. No route wiring, persistence, profile fetch, publication, matching, ranking, or execution.

## Purpose
Validate a narrow request shape for a future, explicitly consented creator-discovery workflow. This helper is not a consent verifier, disclosure authorizer, or readiness gate.

## Inputs
- Request: creator/tenant IDs, allowlisted field metadata, strict `consent === true`, consent policy version/fingerprint, consent/grant/expiry timestamps.
- Scope: exact creator, tenant and purpose `creator_public_disclosure_preflight`.
- Actor: creator role; actor and user IDs must match the scoped creator; tenant must match.
- Clock: non-negative safe integer.

## Allowed fields
`displayName`, `skills`, `serviceCategory`, `publicPortfolioSummary` only. Contact, precise location, financial, protected, unknown and duplicate fields fail closed. Values are bounded, non-empty strings; the output contains only field names and supplied value fingerprints.

## Output semantics
- `outcome: disclosure_preflight_valid` and `preflightValid: true` mean only that shape/scope/allowlist/time checks passed.
- `disclosureReady: false`, `consentVerified: false`, `consentProofVerified: false`, `consentProofRequired: true`.
- `publicationAllowed: false`, `matchingAllowed: false`, `rankingAllowed: false`, `executionAllowed: false`.
- Raw field values are not returned. A syntactically valid fingerprint is not evidence that the underlying value, consent record or proof is authentic.

## Server integration prerequisites (not implemented)
1. Authenticated identity and tenant/resource ownership from server context; never trust client-supplied actor/scope.
2. Persisted consent record, exact policy version, creator, purpose, field scope, timestamp, expiry and revocation.
3. Independently verify signed/immutable proof or server-side record and fingerprint binding; verify current revocation.
4. Enforce data minimization before any read/fetch; only selected, purpose-limited public fields.
5. Separate authorization gate from preflight; publication, discovery and matching remain disabled unless a distinct reviewed gate authorizes them.
6. Audit with privacy-minimized metadata; do not log raw profile fields or proof material.
7. Rights/withdrawal propagation, tenant isolation, race/revocation tests and DPIA/legal review.

## Acceptance tests
- Strict boolean opt-in; false, absent and coercible truthy values reject.
- Scope, actor, purpose, tenant and consent time windows match exactly.
- Unknown/sensitive/duplicate fields, empty values, malformed fingerprints, accessor/proxy objects and oversized arrays fail closed.
- A valid preflight never implies consent proof verified, disclosure readiness, publication, matching, ranking or execution.
- No network, DB, route, external fetch or profile disclosure occurs.

## Decision
The preflight remains a sandbox helper. **Do not wire to production routes or treat its output as permission.**