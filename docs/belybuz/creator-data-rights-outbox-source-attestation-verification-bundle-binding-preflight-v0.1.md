# Source-attestation verification bundle binding preflight v0.1

Pure composition gate for signature-verification, key-snapshot-fingerprint and revocation candidates.

## Controls
- Descriptor-safe snapshots for the input and all component results.
- Tenant/event/consumer, issuer, key ID and key fingerprint cross-binding.
- Requires signature-verification and key-fingerprint candidates to be positive.
- Active-key and explicit `not_revoked` candidate state; unknown/revoked fails closed.
- Revocation chronology, expiry and maximum 120-second freshness.
- No attestation content returned.

## Boundary
Component results and revocation status are caller-supplied and unauthenticated. Bundle binding is not key trust, authoritative revocation, source authorization, persistence or execution permission. No retry, mutation or dispatch.

## Adversarial boundary evidence
A caller can construct positive-looking component booleans and arbitrary well-shaped digest strings. Tests deliberately prove that this composition layer still returns only a candidate and never elevates key trust, authoritative revocation, source authorization, retry permission or execution authority. The upstream component evidence must be verified by trusted orchestration before any future consumer may rely on it.
