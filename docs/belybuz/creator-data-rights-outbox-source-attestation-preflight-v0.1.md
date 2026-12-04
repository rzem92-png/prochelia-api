# Outbox source attestation preflight v0.1

Strict metadata-shape gate; the Ed25519 algorithm label is allowlisted. It validates schema, fixed Ed25519 algorithm label, canonical unpadded base64url encoding for a 64-byte Ed25519 signature (86 characters), issuer/key identifiers, tenant/event/consumer binding, and a bounded validity interval (5 minutes maximum, 30 seconds future skew).

**Important:** this does not verify the cryptographic signature, key trust, issuer authorization, source authority, or payload-to-signature binding. It is only a candidate. No attestation bytes are returned, no mutation or dispatch occurs, and execution remains false. Integration requires a trusted key registry, actual cryptographic verification, revocation/freshness checks, payload canonicalization, and tenant-isolated E2E tests.
