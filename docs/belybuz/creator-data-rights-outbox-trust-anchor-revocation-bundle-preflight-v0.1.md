# Outbox trust-anchor/revocation evidence bundle preflight v0.1

Pure composition candidate linking the root-chain result, trust-anchor pin snapshot, verification-key snapshot and revocation-digest candidate.

## Checks
- strict component schemas and exact expected candidate flags
- tenant/event/consumer, root ID/fingerprint, issuer/key and snapshot cross-binding
- root public-key input bounded to the exact 43-character base64url representation of a 32-byte Ed25519 key before decoding; SHA-256, canonical policy-pin and revocation-snapshot fingerprints are recomputed
- expected fingerprint pins and active/not-revoked candidate statuses
- bounded snapshot freshness, approval chronology and maximum 2-minute evidence TTL
- fail-closed invalid, stale, revoked, unknown or mismatched evidence

## Explicit non-claims
The component flags and policy-pin source are caller-provided. Root trust, key trust, pin provenance, revocation truth/authority, source authorization and authenticity are **not verified**. No mutation, retry, dispatch or execution occurs.

## Hostile-object boundary

The implementation copies own data-descriptor values into null-prototype snapshots and does not perform ordinary property reads on supplied records. Reflection on a Proxy can still invoke its `getPrototypeOf`, `ownKeys`, and `getOwnPropertyDescriptor` traps; those operations are enclosed in fail-closed exception handling, but their external side effects cannot be rolled back. Callers must provide inert data objects across the trust boundary. This preflight is not a sandbox for adversarial Proxy code.
