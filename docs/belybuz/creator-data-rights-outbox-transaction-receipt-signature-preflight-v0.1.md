# BELYBUZ CB-007 — Transaction receipt signature preflight v0.1

Pure sandbox preflight for an Ed25519 signature over the canonical transaction receipt plus its canonical receipt fingerprint, signer key ID, and signing timestamp.

## Checks
- Reuses the canonical receipt fingerprint preflight rather than accepting a separately asserted receipt digest.
- Strict receipt, signature-envelope, signer snapshot, revocation snapshot, and trust-bundle schemas.
- Tenant/event/consumer, transaction/plan/request/idempotency fingerprints, issuer/key ID, and anchor/pin/key/revocation/bundle fingerprints are bound.
- Recomputes the signer public-key fingerprint, signer snapshot fingerprint, revocation digest, and trust-bundle digest.
- Verifies Ed25519 receipt signature, signing-time/key validity, freshness, and revocation-snapshot freshness.
- Rejects unknown outcomes, inconsistent commit/rollback markers, unknown/revoked key status, stale evidence, and hostile/accessor/proxy inputs.

## Limits
A cryptographically valid signature is **not** trusted issuer identity, authoritative key provenance, issuer authorization, authoritative revocation, storage outcome, or permission to retry. Candidate flags from upstream preflights are treated as untrusted claims. All trust, authorization, mutation, retry, dispatch, and execution flags remain false. No data fetch, write, transaction, retry, or side effect is performed.

Draft/sandbox only. Exact-head P0, V7, and Worker CI are required; no merge or deployment.
