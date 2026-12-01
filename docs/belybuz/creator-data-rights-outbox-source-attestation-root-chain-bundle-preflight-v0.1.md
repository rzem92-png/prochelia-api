# Outbox Source Attestation Root-Chain Bundle Preflight v0.1

Pure composition of signature verification, key snapshot fingerprint consistency, root snapshot signature candidate and revocation metadata.

## Binding
Tenant/event/consumer, issuer, key ID, key fingerprint, key snapshot fingerprint and revocation snapshot are cross-bound.

## Fail-closed
All components must be candidates, key must be active, revocation must explicitly say not-revoked, and all snapshots must be fresh.

## Non-claims
Root/key trust, revocation authority and source authorization remain unverified. This bundle is not execution permission. No mutation, retry, dispatch or external side effect.
