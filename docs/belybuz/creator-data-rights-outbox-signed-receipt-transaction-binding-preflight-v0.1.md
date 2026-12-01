# BELYBUZ CB-007 — Signed receipt / transaction binding preflight v0.1

This integration gate reruns the atomic transaction-plan, outcome-reconciliation, and Ed25519 receipt-signature preflights on the same raw inputs, then cross-binds their candidate outputs.

## Acceptance
- The three operation plan is revalidated in its fixed order (CAS claim, unique retry-request insert, audit append).
- Receipt tenant/event/consumer, transaction ID, request and idempotency fingerprints bind to the plan.
- Canonical plan fingerprint is recomputed from fixed-order plan metadata and ordered operations; receipt and expected fingerprint must match it.
- Receipt outcome/commit/rollback markers pass reconciliation and signature checks.
- Receipt fingerprint, signer snapshot, revocation snapshot and trust bundle are independently recomputed by the imported signature preflight.
- Candidate outputs must be explicit, mutually consistent and fail closed.

## Non-claims
No persistent transaction, storage receipt authenticity, issuer authorization, trust-anchor provenance, authoritative revocation, actual commit, retry, dispatch, or side effect is proven or performed. All execution and authority outputs remain false. Draft/sandbox only.
