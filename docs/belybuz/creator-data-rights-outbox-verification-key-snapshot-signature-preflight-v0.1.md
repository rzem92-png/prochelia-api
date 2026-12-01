# Outbox Verification-Key Snapshot Signature Preflight v0.1

Pure sandbox check for a signed verification-key snapshot.

## Controls
- Exact descriptor snapshots for the input, snapshot envelope and trust anchor; no getters or Proxy `get` traps.
- Canonical base64url round-trip checks.
- Tenant/event/consumer binding and signer-key ID binding.
- Expected anchor pin and raw anchor/key SHA-256 recomputation.
- Snapshot fingerprint recomputation and Ed25519 signature verification.
- Key/snapshot/anchor validity and freshness windows.

## Candidate-only output
- `keySnapshotSignatureVerified=true` means the supplied snapshot signature verifies against the supplied anchor public key.
- `anchorPinMatched=true` means the anchor public-key SHA-256 matches the expected pin supplied to this preflight.
- `trustAnchorProvenanceVerified=false`: the pin source/configuration is not authenticated here.
- `keyTrustVerified=false`, `issuerAuthorized=false`, and `revocationVerified=false` remain false.
- No mutation, dispatch, retry, deletion, payment, route or side effect.
