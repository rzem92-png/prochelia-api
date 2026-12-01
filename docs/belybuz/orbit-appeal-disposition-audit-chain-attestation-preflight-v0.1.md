# ORBIT Audit-chain verification attestation preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Check a supplied verifier attestation metadata package against an audit record and ledger snapshot. This does not perform signature or chain verification.

## Checks
- prepared audit record with not-executed/not-authorized state
- fresh same-tenant ledger snapshot
- exact audit, predecessor, sequence, ledger and chain fingerprint binding
- allowlisted signature algorithm and verification method
- claimed verified status, verifier identity/authorization snapshot
- bounded verification chronology and expiry
- strict schemas and hostile-input defenses

## Explicit limits
Signature bytes are not supplied or validated. Key trust, verifier identity, authorization, attestation authenticity, ledger truth and chain cryptographic integrity are **not verified**. No audit write, disposition authorization, deletion, pseudonymization, payment or execution occurs.

## Integration blockers
Cryptographic signature verification, trusted key registry, authenticated verifier, durable ledger snapshot, revocation and freshness checks, append-only persistence, privacy review and adversarial end-to-end testing remain required.
