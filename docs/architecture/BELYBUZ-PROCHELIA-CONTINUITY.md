# BELYBUZ / PROCHÉLIA product continuity

**Status:** accepted product direction; implementation remains staged and production remains NO-GO.

## Decision

BELYBUZ is the new identity and continued evolution of PROCHÉLIA. It is not a separate product to be built alongside PROCHÉLIA. Existing PROCHÉLIA code, data, infrastructure, operational knowledge, audits and validated controls are retained as the product lineage unless a specific component is deliberately replaced through a reviewed migration.

## Non-negotiable migration rules

1. Do not create a parallel BELYBUZ stack or duplicate D1, Workers, R2 buckets, payment accounts, secrets or customer data merely to satisfy the new name.
2. Do not rename production resources, change bindings, move data, alter DNS, rotate secrets or migrate schemas as a cosmetic rename. First produce an inventory and a reversible migration plan.
3. Preserve existing identifiers, tenant boundaries, audit history, accounting invariants, consent records and retention obligations.
4. Keep BELYBUZ capabilities modular. Integrate them into the existing product only through explicit routes, authorization checks, schema compatibility tests and end-to-end coverage.
5. The current PROCHÉLIA Worker and D1 bindings are legacy runtime identifiers, not evidence that the product must remain branded PROCHÉLIA. Their change is a controlled cutover, not a prerequisite for the product identity decision.
6. Maintain independent test fixtures and isolated restore targets where useful; these are validation environments, not a second production product.
7. No production deployment, remote migration, live payment activation, destructive resource change or customer-data movement without explicit human approval and a successful rollback/restore rehearsal.

## Required cutover sequence

1. Inventory source repositories, Workers, D1 databases, R2 buckets, routes, domains, secrets by name only, Stripe configuration and external integrations. Record ownership, environment, jurisdiction and dependencies; never expose secret values.
2. Map each existing PROCHÉLIA component to its BELYBUZ role: retain, refactor, replace or retire. Identify duplicates and orphaned resources before changing anything.
3. Validate canonical migrations against a clean database and a copy of the actual intended target. Compare migration lineage and schema fingerprints; do not infer remote readiness from isolated CI.
4. Validate encrypted backups, checksums, retention/lock policy, EU jurisdiction and a full isolated restore, including application data and migration metadata.
5. Complete tenant-isolation, IDOR, session, accounting-ledger, authorization, rate-limit and authenticated end-to-end tests.
6. Complete Stripe Sandbox end-to-end flows, idempotency, webhook verification, refunds/reconciliation and negative-path tests. Keep live mode disabled.
7. Validate GDPR/legal basis, data minimization, retention/deletion/export, incident response, monitoring, capacity and disaster recovery.
8. Obtain independent review, protect the default branch, require successful CI and human review, then request explicit production authorization.

## Cloudflare read-only re-audit — 2026-12-02

The following observations were obtained from live Cloudflare API reads. They are point-in-time evidence, not permission to change resources.

### Workers and bindings
- Production Worker `prochelia-api` is bound to D1 `prochelia-db`. The latest script-settings read reports global observability disabled, but logs enabled and persisted, invocation logs enabled, traces disabled, full log sampling (`head_sampling_rate: 1`), and query-string redaction disabled. This is a privacy and cost review blocker: inspect whether URLs or query parameters can contain credentials, tokens, personal data or business identifiers. Do not enable more telemetry; an authorized operator must review redaction, sampling and retention before changing settings.
- Preview Worker `prochelia-api-preview` is bound to D1 `prochelia-preview-eu-2026-11-17` and R2 bucket `prochelia-preview-backups-eu-v2`. Its latest script-settings read reports global observability enabled, logs enabled and persisted, invocation logs disabled, traces disabled, real-time issues enabled, full head sampling, and query-string redaction enabled. Confirm this configuration remains proportionate and avoid assuming preview settings are production-safe.
- A direct R2 detail read for `prochelia-preview-backups-eu-v2` returned HTTP 404. The bucket binding therefore does not match an existing bucket visible in this account. Do not create or silently substitute a bucket; reconcile the approved bucket identity first.
- The R2 inventory returned four existing PROCHÉLIA buckets: `prochelia-preview-backups`, `prochelia-preview-backups-eu`, `prochelia-preview-backups-eu-locked`, and `prochelia-production-backups-eu`.
- The three buckets with an `eu` name suffix returned physical location `WEUR` but jurisdiction `default` in the unqualified detail response. Location is not equivalent to an EU jurisdiction guarantee. The connected Cloudflare request interface cannot send the `cf-r2-jurisdiction: eu` header, so EU jurisdiction remains unverified.
- All inspected bucket Object Lock configurations returned no rules. No immutability/retention guarantee can be claimed from the bucket names.

### D1 schema and restore evidence
- Latest read-only inventory confirms `prochelia-db` has 37 tables but no `d1_migrations` registry table. A previous audit reported SQLite `quick_check` success and zero `foreign_key_check` rows; its migration lineage is still not established by the registry.
- Latest read-only inventory confirms `prochelia-preview-eu-2026-11-17` has 95 tables and 23 migration records (latest recorded name `0022_supra_persisted_approvals.sql`). A previous audit reported `quick_check` success and zero FK violations.
- Latest read-only inventory confirms `prochelia-preview-db` has 109 tables and 33 migration records (the returned latest name was `0020_auth_login_rate_limits.sql`). A previous audit reported `quick_check` success and zero FK violations. Its migration history differs from the canonical chain.
- Latest read-only inventory confirms `prochelia-r2-restore-validation-2026-11-18` contains only one table and no migration registry. It is not evidence of a complete application restore.
- The canonical isolated CI chain currently contains 37 migration files (0000–0036). Passing the isolated migration workflow does not prove that any remote database has that exact chain.
- A fresh live table-name comparison (excluding SQLite internal tables) found 37 application tables in production, 94 in the EU preview database and 108 in the legacy preview database. Production is missing 57 table names present in EU preview and has one table name (`notifications`) absent from that preview schema. This is a material schema divergence, not a harmless naming difference; it does not by itself prove which tables are safe or required to migrate.
- The EU preview migration registry contains exactly 23 entries, `0000`–`0022`, matching the first 23 names in the repository's 37-file canonical preview chain. The remaining 14 canonical migrations (`0023`–`0036`) are not recorded as applied there. Do not apply them until every migration's preconditions, data backfill, lock/transaction behavior, tenant ownership and rollback/forward-recovery plan have been reviewed against a cloned target.
- The legacy preview registry has 33 records but does not represent a clean prefix of the canonical chain: it contains divergent migration naming/order and duplicate numeric prefixes (including two distinct `0005` files in the repository's legacy migration directory). It must not be used as the production migration baseline.
- Production has no migration registry, so there is no reliable registry-based proof of which DDL/data migrations were applied. Do not reconstruct history by blindly inserting migration names or replaying all files. Establish a signed schema fingerprint, table/column/index/trigger/foreign-key inventory and independently reconciled migration ledger from verified source and backup evidence first.
- Canonical migration `0023` creates tenant/workspace, membership, invitation and session-context structures but explicitly performs no backfill or tenant assignment. It does not by itself establish tenant ownership for the existing legacy business records. Before any route is enabled, every tenant-bearing domain (clients, missions, intervenants, documents, complaints, operational cases, pricing, notifications, etc.) needs a reviewed ownership mapping, composite tenant keys/FKs where appropriate, isolation tests and a deterministic treatment for ambiguous/orphaned rows.
- Canonical migration `0027` defines payment accounts, transactions, payouts, webhook events, disputes, reconciliation and payment audit tables without a `tenant_id` column or composite tenant-scoped foreign keys. Canonical migration `0033` adds a new tenant-scoped accounting journal model but does not itself reconcile the existing legacy `accounting_ledger` table into it. These are explicit schema/design gates: finance and payment routes must remain hard-stopped until tenant-aware payment ownership, wallet/payout scope, webhook idempotency, ledger opening balances, immutable historical mapping and reconciliation are specified and tested. Do not activate payments merely because their tables exist.
- Canonical migration `0036` replaces the posted-only reversal uniqueness index with a unique index covering all reversal intents. Its own read-only preflight script requires a verified local snapshot and rejects duplicate or invalid reversal references. That preflight has not been run against an approved complete restore, so migration `0036` is not cleared for application.

### Operational conclusion
- The backup, restore and remote-migration workflows remain deliberately hard-stopped. Their CI lint/tests can pass while the operational workflow itself correctly refuses execution.
- The current connector exposes `cf-r2-jurisdiction` in Cloudflare's OpenAPI schema, but its callable `cloudflare.request` interface does not expose a headers argument. Therefore this audit cannot issue the jurisdiction-qualified request; the limitation is in the connected execution surface, not evidence that Cloudflare lacks the API capability.
- No Cloudflare write, R2 upload/download, D1 migration, restore, secret change or Worker deployment was performed during this audit.
- Resolve the preview binding mismatch, establish the exact approved D1 and R2 identities, obtain jurisdiction-qualified evidence through an authorized API client, review production log redaction/sampling/retention, prove a consistent encrypted snapshot and isolated restore, then separately authorize a controlled preview operation.

## Current known blockers carried forward

- GitHub default and working branches were previously observed without branch protection; no rulesets were present. The connected GitHub integration could not administer branch-protection settings. Recheck after administrator action.
- The current preview R2 Worker binding refers to a bucket that returned 404 in the live account inventory.
- R2 bucket names and WEUR physical location do not prove the required EU jurisdiction. Jurisdiction-qualified listing remains outstanding.
- The previous remote D1 migration histories do not match the canonical 37-migration isolated CI baseline; the production D1 has no migration registry table.
- Existing backup objects have not undergone a complete decrypt, integrity and isolated restore validation.
- Stripe Sandbox end-to-end, independent security review and final compliance approval remain incomplete.

## Release gate

**NO-GO** until every required cutover item has current evidence, all critical CI checks pass on the exact candidate SHA, a human reviewer approves the candidate, rollback and restore are proven, and an authorized human explicitly approves production. A green build alone is not a production GO.

## Follow-up verification — 2026-12-02 22:14 UTC

- Rechecked PR #739 at exact head `8285bc338bddf455539508d710ac2c65d1db9ba9`: open, Draft, unmerged. All four workflows completed successfully on that exact SHA: V7 security, isolated trust-evidence/key-rotation/retry-approval tests, migration SQL tests and Worker build validation. The Worker workflow explicitly performs bundle validation only, not deployment.
- A deeper read-only attempt to inspect production D1 table/column metadata was denied by Cloudflare with `SQLITE_AUTH` on the production D1 query endpoint. No schema-column comparison can be claimed from that attempt. Obtain the necessary read-only D1 permission or use a verified encrypted export/restore; do not broaden permissions or use a write path as a workaround.
- The branch protection recheck still reports `main.protected=false` and an empty repository ruleset list. PR #739 reports mergeable, but this is not a substitute for branch protection or approval.
- The above four CI passes supersede the prior transient failing test run on commit `09a327a`; that failure was a mismatched wording assertion, corrected in `8285bc3`. The corrected exact-head run is green.
