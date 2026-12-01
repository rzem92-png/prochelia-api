# ORBIT Creator appeal retention disposition recheck preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate that a short-lived disposition proposal and the current appeal, policy and legal-hold snapshots still match before a future implementation could enter its separate execution-authorization step. This is not wired into #621 or #622.

## Checks
- closed appeal and unchanged version/decision fingerprint
- unchanged retention policy ID/version/fingerprint/class and active claim
- unchanged request ID/fingerprint, allowlisted disposition/reason
- prior proposal and hold snapshot remain unexpired and within a 5-minute proposal window
- latest legal-hold snapshot is fresh (<=5 minutes), clear, and observed after proposal
- exact hold fingerprint/source record/version/fingerprint equality; any change fails closed
- strict scope, schemas, identifiers, fingerprints, timestamps and hostile input defenses

## Explicit limits
No live source read, authentication, legal-hold verification, policy verification, atomic compare-and-swap, authorization, deletion, pseudonymization, audit write, payment or execution. Output flags remain false. The metadata preflight cannot prevent a race; runtime integration must recheck inside an atomic transaction/guard immediately before any separately approved operation.

## Integration blockers
Trusted session/tenant and actor, authoritative current state, atomic D1/registry recheck, idempotency ledger, legal review by jurisdiction, immutable audit, storage/erasure verification, independent approval and end-to-end race tests.

**Draft only; stacked on #622. No merge, route wiring, DB, storage, deployment or Production write.**
