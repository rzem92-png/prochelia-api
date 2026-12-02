# Outbox Verification-Key Snapshot Root Signature Preflight v0.1

Pure sandbox Ed25519 verification that a supplied root-key snapshot signs a canonical verification-key snapshot.

## Controls
- Canonical payload with fixed field order.
- Strict canonical base64url round-trip validation for the 32-byte root public key and 64-byte snapshot signature.
- Ed25519 root-signature verification.
- Root public-key SHA-256 fingerprint binding.
- Key snapshot scope, status, algorithm and freshness checks; observation must follow key issuance, and snapshot expiry must strictly follow observation and remain within key expiry.
- Root snapshot freshness and validity checks; root observation must follow root-key issuance, and root snapshot expiry must strictly follow its observation and remain within root-key expiry.

## Non-claims
The supplied root snapshot/fingerprint is not authenticated by an external trust anchor. A valid signature proves only that the supplied root key signed the canonical payload. Root trust, issuer authorization, revocation truth and operational authority remain false. No mutation, dispatch, retry or side effect.
