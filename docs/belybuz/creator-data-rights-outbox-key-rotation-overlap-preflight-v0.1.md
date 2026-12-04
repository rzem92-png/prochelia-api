# Outbox key-rotation overlap preflight v0.1

Pure candidate validator for a proposed overlap between an active current key and an active previous key in one scoped outbox issuer rotation.

## Checks
- Exact descriptor snapshots for input, scope, rotation and both key records; no property getters or Proxy get traps are read.
- Tenant/event/consumer/purpose binding and policy-fingerprint shape.
- Distinct current/previous key identifiers and fingerprints.
- Approved/active candidate status only; unknown, inactive or revoked states block.
- Safe chronology, validity coverage, overlap duration capped at seven days, retire time bound.
- Rotation snapshot freshness and maximum 120-second TTL.
- Canonical SHA-256 rotation snapshot recomputed and matched to both supplied fingerprints.
- Successful candidates now return a sanitized, descriptor-safe binding snapshot of issuer/scope/policy, rotation chronology, key IDs/fingerprints/status and snapshot freshness; no public/private key material is returned.

## Candidate-only boundary
Caller-supplied policy, rotation, key and status snapshots are not authenticated. This does not prove issuer authorization, key trust, authoritative revocation, source authenticity, persistence, key use, retry, dispatch or execution. All authority and execution flags remain false. The suite contains 11 focused adversarial cases.

Draft/sandbox only. No route, database, storage, key management, mutation or deployment.
