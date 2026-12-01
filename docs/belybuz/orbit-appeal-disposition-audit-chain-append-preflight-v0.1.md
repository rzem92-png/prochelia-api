# ORBIT Audit-chain append readiness preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Validate proposed append metadata for the prepared audit record using a ledger snapshot and short-lived append-lease snapshot.

## Checks
- audit record is prepared, not executed and not authorized
- same-tenant ledger snapshot with bounded freshness
- exact next sequence and predecessor fingerprint metadata
- idempotency fingerprint matches; snapshot claims key absent and no collision
- append lease binds tenant, audit ID, sequence, predecessor and idempotency key
- lease is reserved, current and expires within 60 seconds
- strict scope, schemas, fingerprints and time values

## Explicit limits
This checks supplied metadata only. It does not cryptographically verify chain or ledger snapshot, query durable storage, verify idempotency uniqueness, validate lease authority, atomically reserve a sequence, authorize append, write audit, delete/pseudonymize, pay or execute.

## Integration blockers
Authenticated durable ledger, cryptographic record verification, atomic uniqueness/idempotency and lease management, append-only write, race/replay handling, privacy review, audit/restore and security tests remain required.
