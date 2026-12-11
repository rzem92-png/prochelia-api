import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/apply-preview-d1-migrations.yml", import.meta.url), "utf8");

test("Preview migration is manually gated on main only", () => {
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /github\.ref == 'refs\/heads\/fix\//);
  assert.match(workflow, /inputs\.confirm_preview == 'APPLY_PREVIEW_ONLY'/);
  assert.match(workflow, /EXPECTED_DB_ID:\s*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
});
test("Preview migration workflow pins the dedicated Preview database and forbids production", () => {
  assert.match(workflow, /EXPECTED_DB_NAME:\s*prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /EXPECTED_DB_ID:\s*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /FORBIDDEN_PRODUCTION_DB_ID:/);
  assert.match(workflow, /test "\$EXPECTED_DB_ID" != "\$FORBIDDEN_PRODUCTION_DB_ID"/);
  assert.match(workflow, /confirm_preview == 'APPLY_PREVIEW_ONLY'/);
});

test("Preview migration workflow validates the full canonical migration chain", () => {
  const expected = [
    "0000_auth_foundation.sql",
    "0001_core_business_schema.sql",
    "0002_server_pricing.sql",
    "0003_route_address_provenance.sql",
    "0004_atomic_wallet_ledger.sql",
    "0005_security_rate_limits.sql",
    "0006_copilot_schema.sql",
    "0007_trust_passport_schema.sql",
    "0008_commercial_recruitment_schema.sql",
    "0009_finance_workspace_schema.sql",
    "0010_strategic_schema.sql",
    "0011_final_hardening_schema.sql",
    "0012_national_continuity_schema.sql",
    "0013_master_complement_schema.sql",
    "0014_operational_schema.sql",
    "0015_production_security_events.sql",
    "0016_security_identity_schema.sql",
    "0017_document_security_scans.sql",
    "0018_consolidated_business_schema.sql",
    "0019_backup_verifications.sql",
    "0020_auth_login_rate_limits.sql",
    "0021_supra_audit_events.sql",
    "0022_supra_persisted_approvals.sql",
    "0023_organization_membership_foundation.sql",
    "0024_nexus_cyber_shield.sql",
    "0025_master_complement_initial_seed.sql",
    "0026_payment_runtime_schema.sql",
    "0027_payment_ledger_trigger_hardening.sql"
  ];
  for (const migration of expected) assert.ok(workflow.includes(`"${migration}"`), `missing canonical migration ${migration}`);
});

test("Preview migration workflow encrypts, restores and integrity-checks backup before schema writes", () => {
  const backup = workflow.indexOf("Encrypt and verify fresh backup");
  const publish = workflow.indexOf("Publish encrypted backup before any schema write");
  const apply = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(backup >= 0 && publish > backup && apply > publish);
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /sha256sum.*manifest\.sha256/);
  assert.match(workflow, /expected=.*cat.*manifest\.sha256/);
  assert.match(workflow, /actual=.*sha256sum/);
  assert.match(workflow, /test "\$expected" = "\$actual"/);
});

test("Preview post-migration verification checks security, tenant and payment runtime schemas", () => {
  for (const name of [
    "0016_security_identity_schema.sql",
    "identity_verifications",
    "trusted_devices",
    "mission_security",
    "mission_security_attempts",
    "security_audit",
    "idx_identity_verifications_user",
    "idx_mission_security_intervenant",
    "idx_security_attempts_security",
    "idx_security_audit_mission",
    "0020_auth_login_rate_limits.sql",
    "auth_login_rate_limits",
    "idx_auth_login_rate_limits_window",
    "0021_supra_audit_events.sql",
    "supra_audit_events",
    "idx_supra_audit_events_created_at",
    "idx_supra_audit_events_actor",
    "0022_supra_persisted_approvals.sql",
    "0023_organization_membership_foundation.sql",
    "0024_nexus_cyber_shield.sql",
    "organizations", "organization_memberships", "organization_resource_links", "cyber_ip_blocks", "cyber_security_events",
    "idx_organizations_status", "idx_org_memberships_user_status",
    "idx_org_memberships_org_status_role", "idx_org_resource_links_resource",
    "idx_org_resource_links_org",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events",
    "idx_supra_approval_requests_status_expiry", "idx_supra_approval_requests_tenant_resource",
    "idx_supra_approval_votes_request", "idx_supra_approval_events_request",
    "trg_supra_approval_requests_immutable", "trg_supra_approval_votes_no_update",
    "trg_supra_approval_votes_no_delete", "trg_supra_approval_events_no_update",
    "trg_supra_approval_events_no_delete", "trg_supra_approval_status_transitions",
    "trg_supra_approval_status_evidence",
    "0025_master_complement_initial_seed.sql",
    "0026_payment_runtime_schema.sql",
    "0027_payment_ledger_trigger_hardening.sql",
    "payment_accounts", "wallets", "payment_transactions", "payout_requests",
    "payment_webhook_events", "payment_disputes", "payment_reconciliation",
    "payment_audit", "payment_wallet_ledger",
    "idx_payment_tx_mission", "idx_payment_tx_intervenant", "idx_payout_user",
    "idx_wallet_ledger_user_date", "idx_wallet_ledger_tx", "idx_cyber_ip_blocks_active", "idx_cyber_security_events_date",
    "trg_payment_wallet_ledger_require_wallet", "trg_payment_wallet_ledger_guard_balances",
    "trg_payment_wallet_ledger_apply", "trg_payment_wallet_ledger_no_update",
    "trg_payment_wallet_ledger_no_delete",
    "trg_cyber_security_events_no_update",
    "trg_cyber_security_events_no_delete",
    "trg_cyber_security_events_no_replace"
  ]) assert.ok(workflow.includes(name), `missing post-migration verification for ${name}`);
});

test("Preview migration workflow accepts only empty D1, exact 24-entry baseline, or exact 28-entry reviewed registry", () => {
  assert.match(workflow, /SELECT type, name FROM sqlite_master ORDER BY type, name/);
  assert.match(workflow, /registry_present/);
  assert.match(workflow, /non_internal/);
  assert.match(workflow, /len\(local\) != 28/);
  assert.match(workflow, /remote == base/);
  assert.match(workflow, /schema_inventory=sorted/);
  assert.match(workflow, /len\(schema_inventory\)==170/);
  assert.match(workflow, /56cabcfc318cc6760b8966a53025edce5ce29fffca5a10531aa5204811bbe948/);
  assert.match(workflow, /hashlib\.sha256/);
  assert.match(workflow, /Baseline schema fingerprint/);
  assert.match(workflow, /0025_master_complement_initial_seed\.sql/);
  assert.match(workflow, /0026_payment_runtime_schema\.sql/);
  assert.match(workflow, /0027_payment_ledger_trigger_hardening\.sql/);
  assert.match(workflow, /exact reviewed 24-entry Preview baseline and exact 170-object SQL-definition SHA-256 verified/);
  assert.match(workflow, /remote == local/);
  assert.match(workflow, /pre-migration schema differs from all reviewed safe states/);
  assert.doesNotMatch(workflow, /legacy=/);
  assert.doesNotMatch(workflow, /baseline=\(local-pending\)\|legacy/);
});

test("Preview migration workflow verifies the final registry exactly after applying the pending migrations", () => {
  assert.match(workflow, /Verify exact reviewed Preview migration registry after apply/);
  assert.match(workflow, /expected=local/);
  assert.match(workflow, /remote != expected/);
  assert.doesNotMatch(workflow, /legacy=/);
  assert.match(workflow, /final Preview migration registry exactly matches/);
});

test("Preview D1 migration requires an encrypted R2 EU backup round-trip before any schema write", () => {
  assert.match(workflow, /AWS_ACCESS_KEY_ID: \$\{\{ secrets\.R2_EU_ACCESS_KEY_ID \}\}/);
  assert.match(workflow, /AWS_SECRET_ACCESS_KEY: \$\{\{ secrets\.R2_EU_SECRET_ACCESS_KEY \}\}/);
  assert.match(workflow, /R2_BUCKET: belybuz-preview-backups-eu/);
  assert.match(workflow, /R2_ENDPOINT: https:\/\/f2a79e9fa41566a8ec80fb24c02c60eb\.eu\.r2\.cloudflarestorage\.com/);
  const upload = workflow.indexOf("Upload encrypted backup and manifest to private R2 EU bucket");
  const verify = workflow.indexOf("Download R2 backup and verify encrypted round-trip");
  const artifact = workflow.indexOf("Publish encrypted backup before any schema write");
  const apply = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(upload >= 0 && verify > upload && artifact > verify && apply > artifact);
  assert.match(workflow, /PRAGMA integrity_check/);
  assert.match(workflow, /PRAGMA foreign_key_check/);
  assert.match(workflow, /R2 round-trip checksum mismatch/);
});

test("Preview migration refuses to export D1 unless R2 bucket jurisdiction is verified as EU", () => {
  const eu = workflow.indexOf("Verify R2 backup bucket EU jurisdiction before exporting sensitive D1 data");
  const exportStep = workflow.indexOf("Export only Preview D1 before migration");
  const upload = workflow.indexOf("Upload encrypted backup and manifest to private R2 EU bucket");
  const apply = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(eu >= 0 && exportStep > eu && upload > exportStep && apply > upload);
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
});


test("Preview migration workflow checks out the exact dispatched main commit", () => {
  assert.match(workflow, /ref: \$\{\{ github\.sha \}\}/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /ref: integration\/nexus-supra-core-preview-2026-11-16/);
  assert.match(workflow, /0021_supra_audit_events\.sql/);
  assert.match(workflow, /0022_supra_persisted_approvals\.sql/);
  assert.match(workflow, /0023_organization_membership_foundation\.sql/);
  assert.match(workflow, /0024_nexus_cyber_shield\.sql/);
});

test("Preview migration workflow verifies every persisted approval table, index and trigger", () => {
  for (const name of [
    "supra_approval_requests",
    "supra_approval_votes",
    "supra_approval_events",
    "idx_supra_approval_requests_status_expiry",
    "idx_supra_approval_requests_tenant_resource",
    "idx_supra_approval_votes_request",
    "idx_supra_approval_events_request",
    "trg_supra_approval_requests_immutable",
    "trg_supra_approval_votes_no_update",
    "trg_supra_approval_votes_no_delete",
    "trg_supra_approval_events_no_update",
    "trg_supra_approval_events_no_delete",
    "trg_supra_approval_status_transitions",
    "trg_supra_approval_status_evidence"
  ]) assert.ok(workflow.includes(name), `missing persisted approval schema verification: ${name}`);
  assert.match(workflow, /actual_triggers != expected_triggers/);
});

test("Preview migration commands use only the dedicated migration-only D1 config", () => {
  assert.match(workflow, /Path\("wrangler\.preview-migrations\.jsonc"\)/);
  assert.match(workflow, /db\["binding"\] == "PREVIEW_DB"/);
  assert.match(workflow, /db\["migrations_dir"\] == "migrations-preview-canonical"/);
  assert.match(workflow, /--config wrangler\.preview-migrations\.jsonc/);
  assert.doesNotMatch(workflow, /--config wrangler\.jsonc/);
  assert.doesNotMatch(workflow, /Path\("wrangler\.jsonc"\)/);
});

test("all canonical migrations required by the remote apply gate physically exist in the checked-out source", async () => {
  const expected = [
    "0000_auth_foundation.sql", "0001_core_business_schema.sql", "0002_server_pricing.sql",
    "0003_route_address_provenance.sql", "0004_atomic_wallet_ledger.sql",
    "0005_security_rate_limits.sql", "0006_copilot_schema.sql",
    "0007_trust_passport_schema.sql", "0008_commercial_recruitment_schema.sql",
    "0009_finance_workspace_schema.sql", "0010_strategic_schema.sql",
    "0011_final_hardening_schema.sql", "0012_national_continuity_schema.sql",
    "0013_master_complement_schema.sql", "0014_operational_schema.sql",
    "0015_production_security_events.sql", "0016_security_identity_schema.sql",
    "0017_document_security_scans.sql", "0018_consolidated_business_schema.sql",
    "0019_backup_verifications.sql", "0020_auth_login_rate_limits.sql",
    "0021_supra_audit_events.sql", "0022_supra_persisted_approvals.sql",
    "0023_organization_membership_foundation.sql",
    "0024_nexus_cyber_shield.sql",
    "0025_master_complement_initial_seed.sql",
    "0026_payment_runtime_schema.sql",
    "0027_payment_ledger_trigger_hardening.sql"
  ];
  const actual = new Set(await readdir(new URL("../migrations-preview-canonical/", import.meta.url)));
  const missing = expected.filter(name => !actual.has(name));
  assert.deepEqual(missing, [], "migration apply must not proceed with missing canonical source files");

  assert.match(workflow, /canonical_dir = Path\("migrations-preview-canonical"\)/);
  assert.match(workflow, /Missing canonical migration/);
  assert.doesNotMatch(workflow, /p = Path\("migrations"\) \/ name/);
});

test("Preview migration refuses export unless the exact D1 database has explicit EU jurisdiction", () => {
  const gate = workflow.indexOf("Verify Preview D1 identity and EU jurisdiction before export");
  const exportStep = workflow.indexOf("Export only Preview D1 before migration");
  assert.ok(gate >= 0 && exportStep > gate, "D1 jurisdiction gate must precede export");
  assert.match(workflow, /database\/\$EXPECTED_DB_ID/);
  assert.match(workflow, /\.result\.uuid == \$id/);
  assert.match(workflow, /\.result\.name == \$name/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /refusing export and migration/);
});


test("Preview D1 metadata guard strips only CR/LF from the Cloudflare API token", () => {
  const gate = workflow.slice(
    workflow.indexOf("Verify Preview D1 identity and EU jurisdiction before export"),
    workflow.indexOf("Export only Preview D1 before migration")
  );
  assert.match(gate, /tr -d '\\r\\n'/);
  assert.doesNotMatch(gate, /tr -d '\\\\r\\\\n'/);
  assert.match(gate, /Authorization: Bearer \$token/);
  assert.doesNotMatch(workflow, /tr -d '\\\\r\\\\n'/, "no workflow step may use the over-escaped token sanitizer");
});

test("restore workflows recognize the new EU Preview backup and never target Preview for restore", async () => {
  const [restore, restoreV2, verify, verifyV2, productionRestore] = await Promise.all([
    readFile(new URL("../.github/workflows/restore-preview-d1-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/restore-preview-d1-test-v2.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/verify-restored-d1-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/verify-restore-v2-integrity.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/restore-production-backup-isolated-test.yml", import.meta.url), "utf8")
  ]);
  const previewName = "prochelia-preview-eu-2026-11-17";
  const previewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
  assert.ok(restore.includes(`database=${previewName}`));
  assert.ok(restoreV2.includes(`database=${previewName}`));
  for (const workflow of [restore, restoreV2, verify, verifyV2, productionRestore]) {
    assert.ok(workflow.includes(previewId), "restore/verification target guard must forbid EU Preview D1");
  }
});
