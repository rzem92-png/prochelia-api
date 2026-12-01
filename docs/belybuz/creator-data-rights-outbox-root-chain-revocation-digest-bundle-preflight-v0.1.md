# Outbox Root-Chain Revocation Digest Bundle Preflight v0.1

Pure composition preflight binding root-chain verification candidate, key snapshot identifiers and canonical revocation digest candidate.

## Controls
- Exact component candidate flags.
- Tenant/event/consumer/issuer/key/fingerprint cross-binding.
- Revocation digest consistency candidate required.
- Status alignment and strict status enum.
- Freshness and maximum 2-minute TTL.

## Non-claims
Root/key trust, revocation authority and source authorization remain unverified. Revoked status is a structurally bound candidate but downstream must fail closed; this bundle does not authorize actions. No mutation, retry, dispatch or side effect.
