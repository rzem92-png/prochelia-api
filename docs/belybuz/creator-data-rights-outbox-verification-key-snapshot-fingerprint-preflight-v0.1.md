# Outbox Verification-Key Snapshot Fingerprint Preflight v0.1

Pure sandbox integrity validation of a supplied Ed25519 verification-key snapshot.

## Bound canonical fields
Issuer, key ID, tenant/event/consumer, algorithm, public-key material, key fingerprint, status, policy fingerprint, key validity, snapshot observation and expiry.

## Controls
- Canonical JSON fixed field order.
- SHA-256 recomputation.
- Expected snapshot fingerprint binding.
- Scope and algorithm/status policy.
- Freshness, key validity and snapshot TTL.

## Non-claims
Fingerprint consistency does not authenticate the snapshot, establish trust in the issuer or key, prove revocation state, or authorize source. No mutation, dispatch, retry or external side effect.
