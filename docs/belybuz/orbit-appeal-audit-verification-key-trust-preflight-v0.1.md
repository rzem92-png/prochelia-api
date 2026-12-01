# ORBIT Audit verification key trust metadata preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Check supplied key trust and revocation snapshots against an audit verification attestation. This does not inspect key material or verify a signature.

## Checks
- attestation, key, tenant and fingerprint binding
- allowlisted public key type and algorithm
- key purpose, active status, effective/expiry window and policy version
- trust-policy and rotation-record fingerprint shape
- fresh revocation snapshot with not-revoked claim
- revocation snapshot exact key/version binding
- strict scope, schemas and chronology

## Explicit limits
Key trust, revocation truth, key authority, rotation integrity and cryptographic signature validity are **not verified**. No key material, audit write, disposition authorization, deletion, pseudonymization, payment or execution occurs.

## Integration blockers
Trusted key registry, authenticated source, cryptographic key parsing/signature verification, revocation/rotation atomic checks, policy verification, privacy review and adversarial end-to-end testing remain required.
