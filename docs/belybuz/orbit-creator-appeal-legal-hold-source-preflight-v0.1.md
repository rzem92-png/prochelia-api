# ORBIT Creator appeal legal-hold source metadata preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate the metadata shape and binding of a proposed legal-hold snapshot to a source-record and independent-verification attestation. This complements #621's freshness/status guard but does not wire into it.

## Checks
- closed appeal, creator and tenant binding
- allowlisted source type/system/authority/access basis
- exact source record/version/fingerprint binding to the hold snapshot
- source chronology, bounded 24-hour freshness and expiry
- hold snapshot freshness (maximum 1 hour) and source-expiry bound
- verification snapshot binding, freshness (maximum 30 minutes), role/method allowlists and conflict attestation
- verifier identity distinct from source owner, request actor and creator
- strict plain-object schemas, unknown-field rejection and hostile getter/Proxy fail-closed behavior

## Explicit limits
This validates **claims and metadata only**. It does not authenticate any actor, access a registry, verify a signature, prove that a source is authoritative, or establish that a legal hold is absent/present. `provenanceVerified=false`, `authoritativeSourceVerified=false`, `legalHoldVerified=false`, and disposition/deletion/pseudonymization/audit/payment/execution flags remain false.

## Integration blockers
Authenticated tenant/actor, authoritative legal-hold registry/API, signed or independently verified source record, persisted verification and recusal evidence, atomic recheck, jurisdiction-specific retention/legal review, privacy-safe audit, storage controls and end-to-end testing.

**Draft only; stacked on #621. No merge, route wiring, DB, storage, deployment or Production write.**
