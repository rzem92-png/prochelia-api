# BELYBUZ — Receipt-signature policy binding preflight v0.1

## Scope
A pure candidate validator binds the preceding transaction-receipt signature candidate to a caller-supplied policy snapshot, expected signer/key pins, key snapshot fingerprint, policy fingerprint and revocation snapshot fingerprint/version.

## Integration binding
The upstream receipt-signature verifier exposes `signedAtMs` plus the exact tenant/event/consumer, issuer, key ID, algorithm, signer-key fingerprint, key-snapshot fingerprint and revocation policy/fingerprint it validated. This preflight binds all these values to the supplied snapshots and policy; callers must not synthesize or override them.

## Controls
- Exact schemas and scope (tenant/event/consumer/purpose).
- Descriptor-safe snapshots for every input; accessor fields and unexpected keys fail closed.
- Expected issuer, key ID, algorithm, key and snapshot fingerprints.
- Expected key-policy fingerprint and revocation policy version/fingerprint.
- Recomputed canonical SHA-256 policy fingerprint.
- Bounded policy validity and evidence freshness; future-dated or expired key/revocation evidence is rejected.
- Signature timestamp must fall inside the signer's validity window; key-snapshot expiry cannot exceed key expiry; policy and evidence chronology must be internally consistent.
- Strict Ed25519/active/not-revoked candidate requirements.
- Candidate must have all non-authorizing flags false.

## Limits
Policy and expected pins are supplied inputs; their authenticity and authority are not established. This module cannot authorize a signer, establish actual revocation truth, verify storage outcome, permit retries, dispatch, or execute. No network, persistence, mutation, or side effects.

## Tests
Adversarial checks cover scope mismatch, expected pin mismatch, stale/revoked evidence, unsafe limits, altered authorization flags, strict schema and hostile proxies.

Draft/sandbox only. Exact-head CI is required; no merge or deployment.
