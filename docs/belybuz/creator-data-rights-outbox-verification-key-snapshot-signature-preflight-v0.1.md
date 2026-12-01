# Outbox verification-key snapshot signature preflight v0.1

Pure sandbox check for a signed verification-key snapshot. It validates strict schema, tenant/event/consumer binding, signer-key binding, expected anchor pin, anchor/snapshot freshness, public-key fingerprint recomputation, canonical snapshot fingerprint, and Ed25519 signature.

## Candidate-only output

- `keySnapshotSignatureVerified=true` means the supplied snapshot signature verifies against the supplied anchor public key.
- `anchorPinMatched=true` means the anchor public-key SHA-256 matches the expected pin supplied to this preflight.
- `trustAnchorProvenanceVerified=false`: the pin source/configuration is not authenticated here.
- `keyTrustVerified=false`, `issuerAuthorized=false`, and `revocationVerified=false` remain false.
- No mutation, dispatch, retry, deletion, payment, route or side effect.

The key snapshot fingerprint canonicalization matches the prior fingerprint preflight fields; the signature canonicalization additionally binds schema version, signer key ID and the snapshot fingerprint.
