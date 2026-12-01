# Outbox Verification-Key Snapshot Root Signature Preflight v0.1

Pure sandbox Ed25519 verification that a supplied root-key snapshot signs a canonical verification-key snapshot.

## Controls
- Canonical payload with fixed field order.
- Ed25519 root-signature verification.
- Root public-key SHA-256 fingerprint binding.
- Key snapshot scope, status, algorithm and freshness checks.
- Root snapshot freshness and validity checks.

## Non-claims
The supplied root snapshot/fingerprint is not authenticated by an external trust anchor. A valid signature proves only that the supplied root key signed the canonical payload. Root trust, issuer authorization, revocation truth and operational authority remain false. No mutation, dispatch, retry or side effect.
