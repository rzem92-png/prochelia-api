import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/apply-preview-d1-migrations.yml", import.meta.url), "utf8");
const migrationDir = new URL("../migrations-preview-canonical/", import.meta.url);

test("Preview D1 migration runbook is explicitly and unconditionally fail-closed", () => {
  assert.match(workflow, /migrations D1 Preview \(HARD STOP\)/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /migration-hard-stop:/);
  assert.match(workflow, /intentionally fail-closed|intentionnellement fail-closed/i);
  assert.match(workflow, /exit 1/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
});

test("Disabled Preview migration workflow has no credentials, remote commands or storage side effects", () => {
  for (const forbidden of [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "BACKUP_ENCRYPTION_KEY",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "wrangler",
    "cloudflarestorage.com",
    "api.cloudflare.com",
    "--remote",
    "d1 migrations apply",
    "d1 export",
    "aws s3 cp",
    "r2 bucket create"
  ]) assert.doesNotMatch(workflow, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `disabled workflow must not contain operational capability: ${forbidden}`);
});

test("Hard-stop documents all release prerequisites and the 23-versus-37 migration mismatch", () => {
  for (const evidence of [
    "1fc258c9c8d25e5e7b89241504218bf102afbf27",
    "23 entries",
    "37 SQL migrations",
    "R2 bucket name",
    "EU jurisdiction",
    "consistent encrypted backup",
    "isolated restore",
    "explicit human approval"
  ]) assert.ok(workflow.includes(evidence), `missing hard-stop evidence: ${evidence}`);
});

test("Canonical Preview migration inventory contains exactly 37 sequential migrations 0000–0036", async () => {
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
    "0023_tenant_workspace_foundation.sql",
    "0024_tenant_owner_continuity_guards.sql",
    "0025_tenant_membership_context_invalidation.sql",
    "0026_tenant_membership_context_delete_invalidation.sql",
    "0027_payment_transaction_payout_schema.sql",
    "0028_tenant_membership_user_identity_immutable.sql",
    "0029_tenant_membership_tenant_identity_immutable.sql",
    "0030_tenant_invitation_acceptor_email_guard.sql",
    "0031_security_rate_limit_retention.sql",
    "0032_tenant_invitation_evidence_integrity.sql",
    "0033_tenant_scoped_accounting_ledger.sql",
    "0034_supra_append_only_audit_guards.sql",
    "0035_accounting_entity_base_currency_guard.sql",
    "0036_accounting_journal_actor_membership_guards.sql"
  ];
  const actual = (await readdir(migrationDir)).filter(name => name.endsWith(".sql")).sort();
  assert.deepEqual(actual, expected, "canonical migration directory must exactly match the reviewed 37-file inventory");
});

test("Every canonical Preview migration matches its Git blob SHA-1 pin", async () => {
  const manifest = await readFile(new URL("../migrations-preview-canonical/SHA1SUMS", import.meta.url), "utf8");
  const pins = new Map(
    manifest.split(/\r?\n/)
      .filter(line => /^[0-9a-f]{40}\s+\S+\.sql$/.test(line.trim()))
      .map(line => {
        const [sha, name] = line.trim().split(/\s+/);
        return [name, sha];
      })
  );
  const files = (await readdir(migrationDir)).filter(name => name.endsWith(".sql")).sort();
  assert.equal(pins.size, 37, "manifest must pin exactly 37 SQL migrations");
  assert.deepEqual([...pins.keys()].sort(), files, "manifest and canonical migration inventory must match exactly");

  for (const name of files) {
    const bytes = await readFile(new URL(name, migrationDir));
    const header = Buffer.from(`blob ${bytes.length}\0`);
    const actual = createHash("sha1").update(header).update(bytes).digest("hex");
    assert.equal(actual, pins.get(name), `Git blob pin mismatch for ${name}`);
  }
});

test("restore workflows recognize the new EU Preview backup and never target Preview for restore", async () => {
  const [restore, restoreV2, verify, verifyV2, productionRestore] = await Promise.all([
    readFile(new URL("../.github/workflows/restore-preview-d1-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/restore-preview-d1-test-v2.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/verify-restored-d1-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/verify-restore-v2-integrity.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/restore-production-backup-isolated-test.yml", import.meta.url), "utf8")
  ]);
  const previewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
  for (const [name, candidate] of [["legacy restore", restore], ["legacy restore v2", restoreV2]]) {
    assert.match(candidate, /HARD STOP/);
    assert.match(candidate, /exit 1/);
    assert.doesNotMatch(candidate, /secrets\\./);
    assert.doesNotMatch(candidate, /wrangler@4 d1 (?:export|execute)/);
    assert.doesNotMatch(candidate, /gh run download/);
    assert.ok(candidate.includes("No restore"), `${name} must explicitly report that no restore was attempted`);
  }
  for (const candidate of [verify, verifyV2]) {
    assert.ok(candidate.includes(previewId), "read-only verification target guard must forbid EU Preview D1");
  }
  assert.match(productionRestore, /HARD STOP/);
  assert.match(productionRestore, /exit 1/);
  assert.doesNotMatch(productionRestore, /secrets\\./);
  assert.doesNotMatch(productionRestore, /wrangler@4 d1 (?:export|execute)/);
  assert.doesNotMatch(productionRestore, /gh run download/);
});
