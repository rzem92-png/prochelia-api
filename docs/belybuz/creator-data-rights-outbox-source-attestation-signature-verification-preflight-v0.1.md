# Outbox Source Attestation Signature Verification Preflight v0.1

Pure sandbox Ed25519 signature verification for a creator-data-rights outbox source attestation.

## Controls
- Canonical payload with fixed field order.
- Ed25519 signature verification against a supplied raw public key.
- Key ID and issuer bound to the attestation.
- Tenant/event/consumer scope binding.
- Key status must be active in the supplied snapshot.
- Attestation and key snapshot freshness windows.
- Attestation issuance must fall within key validity.
- Strict schemas, encoding and fail-closed errors.

## Non-claims
The public key snapshot is not authenticated, key trust and issuer authorization are not established, revocation authority is not verified, and the verified signature is only a candidate. No storage, mutation, dispatch, retry or external side effect occurs.
