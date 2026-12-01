# Outbox Source Attestation Verification Bundle Binding Preflight v0.1

Pure composition preflight binding signature-verification candidate, key-snapshot fingerprint candidate and revocation snapshot to one tenant/event/consumer/issuer/key.

## Controls
- Exact component schemas and candidate-state checks.
- Issuer, key ID and key fingerprint cross-binding.
- Tenant/event/consumer isolation across all components.
- Active key and explicit `not_revoked` status required.
- Freshness and TTL checks.
- Descriptor-based snapshots prevent getter and Proxy `get` traps.

## Non-claims
Component outputs and revocation snapshot are untrusted claims. This composition does not authenticate key trust, revocation authority or issuer authorization. It is not a release or execution permission. No mutation, retry, dispatch or side effect.
