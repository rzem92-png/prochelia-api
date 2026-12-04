# Outbox trust-anchor pin provenance preflight v0.1

Pure metadata/integrity candidate that binds a supplied Ed25519 root-anchor snapshot to a scoped policy-pin snapshot.

## Checks
- strict plain-object schemas and allowlisted source labels
- tenant/event/consumer, issuer, anchor ID and key ID binding
- root public-key decoding is bounded to the exact 43-character base64url representation of a 32-byte Ed25519 key before decoding, then SHA-256 fingerprint is recomputed
- expected anchor fingerprint pin binding
- fixed canonical policy-pin payload and SHA-256 recomputation
- active candidate states, approval chronology, bounded validity, and fresh snapshots (maximum 2 minutes)
- fail-closed malformed, stale, mismatched, or unknown inputs

## Explicit non-claims
The policy-pin snapshot and source labels are caller-supplied; their source, authorization, authenticity, and trust are **not verified**. A consistent pin is only a candidate, not a trusted root or authorization. No revocation verification, key trust, mutation, retry, dispatch, or execution occurs.
