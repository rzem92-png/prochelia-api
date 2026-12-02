# Verification-key snapshot fingerprint preflight v0.1

Pure canonical fingerprint candidate for a scoped Ed25519 verification-key snapshot.

## Controls
- Descriptor-safe exact snapshots; no caller getters or Proxy `get` traps.
- Scope and key ID binding, Ed25519 allowlist, active status, strict public-key encoding shape.
- Bounded issuance, expiry and snapshot freshness.
- Canonical SHA-256 recomputation for both decoded raw public-key bytes and the complete snapshot, with expected-fingerprint binding.
- Observation must follow key issuance; snapshot expiry must strictly follow observation and remain within key expiry.
- Fail-closed malformed, stale, mismatched and hostile inputs.

## Boundary
Fingerprint consistency is integrity only. It does not authenticate the snapshot source, establish trust-anchor provenance, issuer authorization, revocation or key use. No mutation, dispatch or execution.