# BELYBUZ — VTC migration reconciliation and safe preflight

Status: implementation gate / documentation only. This document does not authorize or execute a D1 migration.

## Verified baseline (2026-12-17)

- API VTC foundation PR #997 head: `faa2247b2e1d2761c8ecee40d0113ed9acfcca3d`.
- API VTC overview PR #1019 head: `18076e2331160121dfeb07a6ca90c2eea2c0fdbf`, based on #997.
- Isolated EU D1: `belybuz-e2e-isolated-eu`, UUID `2367e26d-10b6-4766-8bce-2eb498327f93`.
- Read-only inspection found zero `vtc_*` tables.
- Direct read-only query of `d1_migrations` on the isolated E2E D1 returned exactly 31 applied rows, IDs 1–31, a contiguous sequence from `0000_auth_foundation.sql` through `0030_home_services_visit_idempotency.sql`. IDs 25–31 are `0024_home_services_tenant_workflow.sql`, `0025_home_services_availability_slots.sql`, `0026_home_services_visit_lifecycle.sql`, `0027_home_services_evidence_consent.sql`, `0028_home_services_dispute_lifecycle.sql`, `0029_home_services_request_visit_state_sync.sql`, and `0030_home_services_visit_idempotency.sql`.
- Direct read-only query of `d1_migrations` on the Preview D1 `prochelia-preview-eu-2026-11-17` (UUID `e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`) returned 26 applied rows, IDs 1–26. Its tail is `0023_organization_membership_foundation.sql`, `0024_nullable_tenant_scope_columns.sql`, `0025_payment_tenant_scope.sql`.
- Both live targets therefore already use migration number 0024 for non-VTC migrations. The E2E target is ahead through 0030; the Preview target is ahead through 0025. A single additive VTC migration must be sequenced after both, but all other target histories and repository workflows still need inspection before selecting its final identity.
- The VTC foundation currently exists as `migrations-preview-canonical/0024_vtc_tenant_domain_foundation.sql`. Its companion canonical-chain test expects an empty database and a chain ending at 0024.

## P0 finding: migration identity collision

The VTC canonical migration's numeric prefix `0024` is not safe to apply to the existing isolated E2E database: that database already uses migration number 0024 for HOME_SERVICES. The current canonical-chain test proves that the VTC schema can be created from a fresh SQLite database; it does not prove that the migration can be applied safely to the existing D1 history.

Do not run the empty-database bootstrap workflow (#1011) against this populated D1. Do not apply the VTC migration under its current identity. Do not assume that merely renaming the file is sufficient: the migration registry, workflow paths, migration ledger, canonical fresh-install chain and any other deployed database histories must agree.

## Required reconciliation before any remote migration

1. Inventory every migration directory and every workflow that selects or applies migrations. Record the exact ordered filenames and checksums from the repository commit under review.
2. Read the D1 migration ledger and compare it with the complete repository migration chain. Record the exact applied prefix and detect gaps, duplicate numeric prefixes, renamed migrations and checksum drift.
3. Establish whether `migrations-preview-canonical` is exclusively a fresh-database bootstrap chain or is also consumed by incremental D1 deployment. Do not conflate it with the populated E2E migration directory.
4. Design one additive VTC migration identity that is strictly after the last applied migration in the target database, while preserving the fresh-install canonical sequence. The final number must be selected only after the full chain and all target histories have been inspected; `0031` is the first sequential candidate after the E2E target's 0030, but it is not approved until all target histories, migration directories and workflow consumers are reconciled.
5. Update all migration references, workflow path filters, migration-order assertions, documentation and rollback/restore manifests atomically in one dependent PR.
6. Test from both states: (a) a fresh empty SQLite database using the complete canonical chain; (b) a restored copy of the populated E2E D1 with the exact 0000–0030 sequence above already applied, while the Preview target has its own applied 0000–0025 sequence described above. Assert no duplicate migration identity, no foreign-key violations, all required VTC tables, and no loss or mutation of pre-existing HOME_SERVICES rows.
7. Test a failed migration on a disposable restored copy and prove the database returns to its pre-migration schema and data fingerprint. Preserve the before/after migration ledger and schema fingerprints.
8. Only after independent review and explicit owner approval may a manually gated workflow target the isolated EU D1. Verify account, database UUID, environment, migration SHA and rollback target immediately before execution.

## Required acceptance evidence

- Exact source SHA and full ordered migration manifest.
- D1 UUID and environment confirmation.
- Before/after migration-ledger snapshots and schema fingerprints.
- Fresh-install and populated-upgrade test logs.
- Foreign-key check = 0 and VTC tenant-isolation tests passing.
- HOME_SERVICES row counts and stable checksums before/after.
- Forced-failure rollback proof on a disposable copy.
- Explicit human approval recorded before any remote write.

## Runtime behavior until the gate is passed

- Keep `/api/vtc/overview` fail-closed with `VTC_SCHEMA_UNAVAILABLE` when the required VTC schema is absent.
- Keep VTC frontend data marked unavailable; do not fabricate zero counts as operational facts.
- Keep VTC mutations, booking, dispatch, tracking and payments disabled.
- No migration, Worker deployment, Pages configuration change or financial action is authorized by this document.

## Non-goals

This document does not change the VTC schema, rename or rewrite a migration, apply DDL, deploy a Worker, enable Production, or authorize Stripe activity.
