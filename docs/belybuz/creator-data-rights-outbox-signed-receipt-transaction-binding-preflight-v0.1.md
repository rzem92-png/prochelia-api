# BELYBUZ — Integrated signed receipt / policy / transaction binding preflight v0.1

## Scope

Sandbox-only, pure candidate join for transaction-plan validation, outcome-reconciliation shape, receipt signature verification, and explicit signature-policy binding.

The preflight requires caller-provided signer, revocation, trust-bundle, policy, and expected-policy snapshots. It descriptor-snapshots hostile inputs and passes only sanitized records to dependencies.

## Candidate chain

1. Atomic transaction-plan candidate.
2. Outcome reconciliation candidate (reported result only; storage outcome remains unverified).
3. Receipt signature candidate (cryptographic integrity candidate only).
4. Signature-policy binding candidate (policy fingerprint and snapshot binding only).

The output `integrated_signed_receipt_policy_transaction_binding_candidate` is a validation candidate, not an authorization or transaction state.

## Fail-closed conditions

- Any schema, scope, operation-array, receipt, signature, key, revocation, trust-bundle, policy, or expected-policy mismatch.
- Descriptor-safe snapshot validation rejects getters, unexpected keys and hostile Proxy input without property reads.
- Hostile Proxy/accessor inputs or descriptor snapshot failure.
- Unknown/ambiguous transaction outcomes.
- Dependency candidate outputs that claim authority, mutation, retry, dispatch, or execution.
- Policy-binding candidate missing, stale, inconsistent, or noncandidate.

## Explicit non-claims

No trusted policy provenance, trust-anchor authority, authoritative revocation, issuer authority, storage outcome, persistent commit/rollback proof, mutation, retry permission, dispatch, or execution is proven or performed. All authorization/execution flags remain false.

## Validation

Tests cover valid candidate joining, policy binding required, mismatched policy rejection, receipt/signature tampering, plan fingerprint/order/shape mismatch, tenant mismatch, unknown outcomes, and hostile Proxy access.

Draft-only. No merge, deploy, persistence, production action, payment, retry, or dispatch.
