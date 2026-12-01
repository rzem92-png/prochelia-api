# Outbox Revocation Snapshot Canonical Fingerprint Preflight v0.1

Pure integrity candidate for a revocation snapshot.

## Bound canonical fields
Issuer, key ID, tenant/event/consumer, key fingerprint, status, checked timestamp, expiry and policy version.

## Controls
- Canonical JSON fixed field order.
- SHA-256 recomputation and expected digest binding.
- Expected key fingerprint binding.
- Tenant/event/consumer isolation.
- Explicit status enum; unknown and revoked block.
- Snapshot freshness/TTL <= 120 seconds.
- Descriptor-based snapshots; getter and Proxy `get` traps fail closed without invocation.

## Non-claims
Fingerprint consistency does not authenticate source or authority, prove revocation state, or authorize action. No mutation, retry, dispatch or side effect.
