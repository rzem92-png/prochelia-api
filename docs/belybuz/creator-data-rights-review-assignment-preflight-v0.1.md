# CB-007 Creator data-rights review assignment preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate a human reviewer assignment snapshot for a creator data-rights request. No review is started and no data rights are fulfilled.

## Checks
- request, subject, tenant, actor, identity and policy fingerprint binding
- review-pending request with a current policy and human-review requirement
- inventory summary fingerprint/count only (no inventory records)
- reviewer role, active authorization, tenant and conflict-free snapshot
- reviewer separated from subject, actor and identity verifier
- assignment deadline, chronology and short expiry
- strict schema and hostile-input defenses

## Explicit limits
Reviewer identity, authorization, conflicts and policy claims are not independently verified. No data read, export, rectification, erasure, restriction, objection handling, decision, notification, audit write or execution occurs.

## Integration blockers
Authenticated reviewer identity, durable assignment/revocation, conflict checks, secure inventory access, legal/policy verification, privacy-reviewed workflow, audit and end-to-end testing remain required.
