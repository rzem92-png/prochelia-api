# BELYBUZ — P0 integration acceptance plan

Baseline: API main `2e5f347f4c462db97583fb17be9be50cab8cdf20` (re-read 2026-12-17). This document is a test specification only. It does not authorize or perform remote writes, migrations, deployment, merge, or financial actions.

## Release gates (all must pass on exact candidate SHA)

### A. Worker + real isolated D1 transactionality
- Run against a dedicated, disposable Cloudflare Worker and isolated D1 binding; local SQLite is not accepted as evidence.
- Force the audit insert to fail after the business write is prepared. Assert the D1 batch is atomic: neither business row nor audit row remains.
- Force the business insert to fail; assert no audit-only row remains.
- Capture before/after row counts and stable request correlation IDs; preserve redacted logs and run URL.
- Repeat on a fresh isolated fixture and verify cleanup is scoped to the fixture tenant only.

### B. Concurrency and idempotency
- Fire at least 20 concurrent requests with the same tenant, same idempotency key and identical canonical payload. Exactly one logical operation may be committed; all successful responses resolve to the same operation.
- Reuse the key with a different canonical payload. Must fail closed with a conflict; no second write.
- Race two distinct keys for the same unique business constraint. Exactly one winner; loser receives a deterministic conflict and no partial audit.
- Retry after simulated timeout and after worker restart. No duplicate side effects.

### C. Authorization and tenant isolation
- Matrix: anonymous, expired session, wrong role, disabled membership, tenant A user requesting tenant B, tenant B user requesting tenant A, and permitted roles.
- Tenant context must come from the server-validated session/membership, never from a browser-supplied organization ID alone.
- Seed identical record identifiers in two tenants; prove reads, aggregates, updates and error details never cross the boundary.
- Verify object-level authorization on every identifier-bearing route; test IDOR for missions, profiles, documents, claims, payouts and VTC records.
- Assert fail-closed behavior when membership/schema/context is absent.

### D. Webhooks and ledger
- Verify provider signature against raw request bytes, timestamp tolerance, replay protection and secret rotation behavior.
- Test duplicate, delayed, out-of-order, malformed and invalid-signature events.
- Keep mission funds, platform fees, refunds, disputes, provider transfers and Live gifts in separate ledger dimensions.
- Enforce immutable append-only journal entries, balanced postings, idempotent settlement and reconciliation against provider event IDs.
- Stripe remains TEST only; no real charge, transfer, refund or payout is in scope.

### E. Migration safety
- Compare canonical migration chain to actual isolated D1 schema and migration ledger.
- Test forward migration, interruption, rerun/idempotency and rollback/recovery on disposable D1 only.
- Never run an empty bootstrap against a populated database. Require explicit expected database UUID and schema fingerprint in the approval record.

## Evidence bundle required per gate
- Exact Git SHA, Worker version/config hash, D1 database UUID (non-secret), test fixture identifier, workflow URL/run ID, timestamps.
- Test command and full pass/fail counts; before/after SQL assertions; sanitized logs.
- Reviewer sign-off and residual-risk record. A green local test or PR CI alone does not satisfy a remote D1 gate.

## Current known blockers to carry forward
- API PR chain #885 → #886 → #887 remains Draft and divergent from main.
- #886's NEXUS Preview validation was cancelled on its previously checked exact head; re-run only as CI validation, not deployment.
- #887 Preview build is not a deployment; the dedicated NEXUS Worker is not assumed to exist.
- VTC schema is absent in the isolated E2E D1; API #1019 must remain fail-closed until an approved incremental migration plan exists.
- R2 jurisdiction and object integrity are separate gates; no backup/restore is authorized by this specification.
- Production remains NO-GO until independent security, legal, operations and recovery acceptance.

## Exit criteria
No gate is marked PASS from code inspection alone. Attach exact-head CI and runtime evidence; record UNKNOWN where evidence is unavailable. No auto-merge or deployment.
