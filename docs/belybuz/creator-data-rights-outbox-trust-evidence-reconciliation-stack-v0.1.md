# BELYBUZ — Trust evidence and outcome reconciliation candidate stack v0.1

## Scope

This document describes the existing pure preflight candidates composed in the clean CB-018 stack. It is a dependency and review map, not an execution protocol.

## Validation layers

1. **Source-attestation signature candidate** — fixed canonical payload, Ed25519 verification, raw-key fingerprint check, scope and freshness validation.
2. **Verification-key snapshot integrity candidate** — recompute raw public-key and snapshot fingerprints; enforce exact schema, key validity, scope and bounded freshness.
3. **Signed-key snapshot candidate** — validate canonical base64url, expected anchor pin, key/snapshot fingerprints and Ed25519 signature against the supplied anchor.
4. **Evidence-bundle candidate** — cross-bind attestation, key snapshot and revocation snapshot to one tenant/event/consumer/issuer/key; require explicit `not_revoked` and fresh evidence.
5. **Revocation fingerprint candidate** — canonical SHA-256, expected digest and key fingerprint binding; `revoked` and `unknown` fail closed.
6. **Trust-anchor/root-chain candidates** — bind supplied root/anchor, pins and revocation evidence with strict descriptor snapshots and freshness checks.
7. **Retry transaction-plan candidate** — validates the exact three-operation plan and scope; does not execute.
8. **Outcome-reconciliation candidate** — validates reported receipt/markers/chronology against the plan; ambiguous outcomes block. It does not read storage.
9. **Receipt-signature and policy-binding candidates** — verify candidate signature/fingerprints and bind a caller-supplied policy snapshot. Policy authenticity/authority remain unverified.
10. **Integrated transaction-binding candidate** — joins the candidates only. It never grants retry, dispatch or execution.

## Required invariants

- Tenant, event, consumer, issuer, key and transaction bindings are exact.
- Inputs are descriptor-snapshotted; getters/accessors and hostile Proxy `get` traps are not invoked.
- The clean mainline stack includes the atomic transaction-plan, receipt fingerprint, receipt signature, policy binding, transaction binding and outcome-reconciliation candidates.
- Arrays are dense, exact, native arrays with bounded operation count/order and no custom keys/accessors.
- Canonical JSON uses fixed fields/order; digests are recomputed, not trusted as caller labels.
- Timestamps are safe integers, chronological, fresh and bounded; unknown/revoked/ambiguous states block.
- Every output keeps authority, storage outcome, mutation, retry, dispatch and execution flags false.

## Evidence boundary

All public keys, trust anchors, pins, policies, revocation records, receipts and storage-outcome labels are caller-supplied. Cryptographic integrity and cross-binding are candidates only; they do not prove trusted provenance, issuer authority, authoritative revocation, actual persisted outcome, commit/rollback, or legal authorization.

## Validation

The consolidated CI command includes the component test files for signature, key snapshot, evidence bundle, revocation fingerprint, trust-anchor/root-chain, transaction plan, reconciliation, receipt signature, policy binding and transaction binding. The workflow path/branch filters are deduplicated and include the new stack.

Draft/sandbox only. No persistence, production write, payment, remote migration, retry, dispatch or deployment.
