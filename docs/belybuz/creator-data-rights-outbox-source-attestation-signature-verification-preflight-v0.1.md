# Source-attestation signature verification preflight v0.1

Pure candidate verifier for a scoped source attestation signed with an Ed25519 verification-key snapshot.

## Controls
- Exact descriptor snapshots for input, scope, attestation and key snapshot; getter and Proxy `get` traps are not invoked.
- Tenant/event/consumer, issuer, key ID, resource type/ID and action binding.
- Strict canonical base64url Ed25519 public-key/signature encoding; recomputed SHA-256 of the decoded 32-byte public key must equal `keyFingerprint` before signature verification.
- Bounded chronology: snapshot observation must not precede key issuance or postdate attestation issuance beyond the allowed skew; snapshot expiry must follow observation, remain fresh, and never outlive the key.
- Signature verification over a canonical allowlisted attestation envelope.
- No attestation content returned from the result.

## Boundary
The key snapshot remains caller supplied. A valid signature does not establish key trust, issuer authorization, source authorization, revocation truth, storage authenticity or execution authority. No mutation, dispatch or external side effect.