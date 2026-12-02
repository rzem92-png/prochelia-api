# BELYBUZ — Trust evidence and outcome reconciliation candidate stack v0.1

## Scope

This document describes the existing pure preflight candidates composed in the clean CB-018 stack. It is a dependency and review map, not an execution protocol.

## Validation layers

1. **Source-attestation signature candidate** — fixed canonical payload, Ed25519 verification, scope/key binding and bounded freshness; the supplied key snapshot is not trusted.
2. **Verification-key snapshot fingerprint candidate** — recompute the canonical snapshot digest; enforce exact schema, algorithm, key validity, scope and bounded freshness.
3. **Signed-key snapshot candidate** — validate canonical base64url, expected anchor pin, key/snapshot fingerprints and Ed25519 signature against the supplied anchor.
4. **Verification-bundle candidate** — cross-bind signature result, key snapshot and revocation snapshot to one tenant/event/consumer/issuer/key; require explicit `not_revoked` and fresh evidence.
5. **Revocation fingerprint candidate** — canonical SHA-256, expected digest and key fingerprint binding; `revoked` and `unknown` fail closed.
6. **Trust-anchor/root-chain candidates** — bind supplied root/anchor, pins and revocation evidence with strict descriptor snapshots and freshness checks.
7. **Retry transaction-plan candidate** — validates the exact three-operation plan and scope; does not execute.
8. **Outcome-reconciliation candidate** — validates reported receipt/markers/chronology against the plan; ambiguous outcomes block. It does not read storage.
9. **Receipt-signature and policy-binding candidates** — verify candidate signature/fingerprints and bind a caller-supplied policy snapshot. Policy authenticity/authority remain unverified.
10. **Key-rotation overlap and cutover candidates** — bind the complete sanitized overlap snapshot, current/previous key fingerprints, chronology and freshness to a cutover proposal; approvals remain caller claims.
11. **Integrated transaction-binding candidate** — joins the candidates only. It never grants retry, dispatch or execution.

## Required invariants

- Tenant, event, consumer, issuer, key and transaction bindings are exact.
- Inputs are descriptor-snapshotted; getters/accessors and hostile Proxy `get` traps are not invoked.
- The clean mainline stack includes descriptor-safe snapshot hardening for trust-anchor pin provenance, source-attestation root-chain bundles, root signatures, revocation fingerprints and root-chain revocation digest bundles, plus atomic transaction-plan, receipt fingerprint, receipt signature, policy binding, transaction binding, outcome reconciliation and key-rotation overlap/cutover candidates.
- Arrays are dense, exact, native arrays with bounded operation count/order and no custom keys/accessors.
- Canonical JSON uses fixed fields/order; digests are recomputed, not trusted as caller labels.
- Timestamps are safe integers, chronological, fresh and bounded; unknown/revoked/ambiguous states block.
- Every output keeps authority, storage outcome, mutation, retry, dispatch and execution flags false.

## Evidence boundary

All public keys, trust anchors, pins, policies, revocation records, receipts and storage-outcome labels are caller-supplied. Cryptographic integrity and cross-binding are candidates only; they do not prove trusted provenance, issuer authority, authoritative revocation, actual persisted outcome, commit/rollback, or legal authorization.

## Validation

The consolidated CI command includes the component tests for source-attestation signature verification, verification-bundle binding, key-snapshot fingerprint/signature, root signature/root-chain, revocation fingerprint, trust-anchor/root-chain, transaction plan, reconciliation, receipt signature, policy binding, transaction binding and key rotation. The workflow path/branch filters are deduplicated and include the new stack.

Draft/sandbox only. No persistence, production write, payment, remote migration, retry, dispatch or deployment.

## Proxy reflection limitation

Descriptor snapshots avoid ordinary property reads and do not invoke caller accessors or Proxy `get` traps. A Proxy may still run `getPrototypeOf`, `ownKeys`, or `getOwnPropertyDescriptor` traps during reflection. Such exceptions fail closed, but any external side effects inside those traps cannot be undone. These preflights are not a sandbox for hostile Proxy code; callers must pass inert data records across the trust boundary.


## Signer-validity containment correction — 2026-12-03

The signed verification-key snapshot candidate now requires the target key's `expiresAtMs` not to exceed the signing anchor's `expiresAtMs`, and the target snapshot's `snapshotExpiresAtMs` not to exceed the anchor snapshot's `snapshotExpiresAtMs`. This prevents a candidate from extending the asserted signer validity window. Dedicated regressions re-fingerprint and re-sign the modified target snapshot before asserting rejection, so the tests isolate the temporal binding rather than merely detecting a stale signature.

This remains candidate-level validation only: the supplied anchor's provenance, authoritative revocation and issuer authorization are not established. The module does not grant key trust, mutation, retry, dispatch or execution.

The Draft branch is currently two commits behind `main`; no automatic rebase or retarget is permitted. The latest exact-head workflow result must be checked after each source/test/documentation commit. Repository `main` was observed unprotected through the GitHub branch metadata endpoint; administrative ruleset configuration and independent verification remain external release blockers.
