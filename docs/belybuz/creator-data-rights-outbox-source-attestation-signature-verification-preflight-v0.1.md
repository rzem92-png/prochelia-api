# Outbox Source Attestation Signature Verification Preflight v0.1

Pure sandbox Ed25519 verification for creator-data-rights outbox source attestations.

## Controls
- Canonical payload with fixed field order.
- Ed25519 verification against a supplied raw public key.
- SHA-256 recomputation of the public-key fingerprint.
- Key ID and issuer bound to the attestation.
- Tenant/event/consumer scope binding.
- Key snapshot status and freshness checks.
- Attestation freshness and issuance-window validation.
- Strict schemas, encoding and fail-closed errors.
- Descriptor-based snapshots prevent input getters and Proxy `get` traps from running.

## Non-claims
The supplied public-key snapshot is not authenticated, key trust and issuer authorization are not established, revocation authority is not verified, and the verified signature is only a candidate. No storage, mutation, dispatch, retry or external side effect occurs.
