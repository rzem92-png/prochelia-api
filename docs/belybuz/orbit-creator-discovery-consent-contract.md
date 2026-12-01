# ORBIT discovery-consent guard

Pure preflight proving a creator's narrow consent to opportunity discovery is current, tenant-bound, creator-actor-authenticated, purpose-specific and revocable.

## Inputs and fail-closed rules
- Exact schema only; rejects malformed objects, accessors, proxies and unknown fields.
- Scope binds creator + tenant + `opportunity_discovery`.
- Only the creator actor can grant/use this consent in this prototype.
- Consent must be explicitly discoverable, not revoked, and inside a bounded validity interval.
- Fingerprint and policy version are carried for upstream audit binding.

## Output
`consent_valid` is a precondition signal only. It explicitly does not disclose profile data, perform matching/ranking, or authorize execution.

## Integration gates
Trusted auth/session, atomic consent version and revocation storage, privacy-purpose limitation, retention and deletion, tenant isolation, rate limits, audit logging, policy review, user-facing consent withdrawal, and race-safe recheck at use time.

## Non-goals
No profile access, match results, AI, route, database, storage, notifications, or deployment.
