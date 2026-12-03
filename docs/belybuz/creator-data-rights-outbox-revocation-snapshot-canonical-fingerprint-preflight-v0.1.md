# Outbox Revocation Snapshot Canonical Fingerprint Preflight v0.1

Pure SHA-256 integrity preflight for a key revocation snapshot.

## Canonical fields
Issuer, key ID, tenant/event/consumer, key fingerprint, status, check time, expiry and policy version.

## Controls
- Canonical fixed-order hashing.
- Expected fingerprint binding.
- Strict status enum.
- Scope binding.
- Freshness and maximum 2-minute TTL.
- Unknown status fail-closed.

## Non-claims
Fingerprint consistency does not verify revocation authority or status truth. A revoked status blocks this preflight; it is still not an authoritative revocation proof. No mutation, retry, dispatch or side effect.


## Composition output
The successful candidate returns the exact `revocationFingerprint` it recomputed. Downstream bundle preflights must bind that value to the same snapshot; this value remains an integrity digest, not revocation authority.
