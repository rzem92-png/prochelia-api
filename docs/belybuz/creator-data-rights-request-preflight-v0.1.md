# CB-007 Creator Data & Permissions Center — rights-request preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate the envelope of an individual data-rights request and a metadata-only inventory proposal. This does not fulfil access, portability, rectification, erasure, restriction or objection rights and is not legal advice.

## Checks
- subject/request/tenant/actor/purpose binding
- bounded allowlisted right types and policy-supplied response window
- identity/representative-verification metadata and short expiry
- policy ID/version/fingerprint, jurisdiction, active/expiry and mandatory human review
- bounded inventory, unique fingerprints and exact owner/tenant scope
- data-class allowlist and action consistency
- export includes only explicitly exportable, non-third-party, non-special, clear-hold, allowlisted metadata
- erasure-eligible metadata excludes legal holds and retention-required records
- strict plain objects, arrays, fingerprints, timestamps and hostile-input defenses

## Explicit limits
Attestations and policy inputs are not independently authenticated or verified. The module does not read user data, calculate legal deadlines, decide lawful basis, render exports, modify records, delete data, revoke permissions, write audit records, send notices or execute. Counts only; no record identifiers or payload are returned.

## Integration blockers
Authenticated subject/representative identity; tenant ACL; authoritative inventory and classification; approved jurisdiction-specific policy/legal review; rights workflow, extensions and exception handling; atomic retention/legal-hold checks; privacy-safe immutable audit; export redaction and secure delivery; deletion/backup handling; storage controls; end-to-end testing.

**Draft only; no route, DB, storage, deployment or Production write.**
