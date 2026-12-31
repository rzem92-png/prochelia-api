import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/apply-belybuz-trace-preview-migrations.yml", import.meta.url), "utf8");
const config = await readFile(new URL("../wrangler.preview-trace-migrations.jsonc", import.meta.url), "utf8");
const deploy = await readFile(new URL("../.github/workflows/deploy-preview-worker-manual.yml", import.meta.url), "utf8");
const generator = await readFile(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url), "utf8");

test("BELYBUZ TRACE migration is manual, exact-confirmed and main-only", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /APPLY_BELYBUZ_TRACE_PREVIEW_ONLY/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /EXPECTED_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /FORBIDDEN_PRODUCTION_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(workflow, /test "\$EXPECTED_DB_ID" != "\$FORBIDDEN_PRODUCTION_DB_ID"/);
});

test("migration runner is pinned to one Preview D1 and exactly the two approved additive migrations", async () => {
  assert.match(config, /"binding": "PREVIEW_DB"/);
  assert.match(config, /"database_id": "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"/);
  assert.match(config, /"migrations_dir": "migrations-preview-belybuz-trace"/);
  const files = (await readdir(new URL("../migrations-preview-belybuz-trace/", import.meta.url))).sort();
  assert.deepEqual(files, ["0036_supra_agent_messages.sql", "0037_experience_missions_and_evidence.sql"]);
  assert.match(workflow, /0036_supra_agent_messages\.sql/);
  assert.match(workflow, /0037_experience_missions_and_evidence\.sql/);
  assert.match(workflow, /exact live Preview migration registry/);
  assert.match(workflow, /0035_invitation_acceptance_guard_hardening\.sql/);
});

test("migration requires an encrypted, EU-locked backup round-trip before D1 writes", () => {
  assert.match(workflow, /R2_BUCKET: prochelia-preview-backups-eu-locked/);
  assert.match(workflow, /r2\/buckets\/\$R2_BUCKET\/lock/);
  assert.match(workflow, /R2_EXPECTED_RETENTION_SECONDS/);
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /r2-backup-attestation\.mjs sign/);
  assert.match(workflow, /r2-backup-attestation\.mjs verify/);
  assert.match(workflow, /PRAGMA integrity_check/);
  assert.match(workflow, /PRAGMA foreign_key_check/);
  const exportStep = workflow.indexOf("Export Preview D1 and validate a local restore");
  const backupStep = workflow.indexOf("Upload, download and verify encrypted EU backup");
  const applyStep = workflow.indexOf("Apply only the two reviewed BELYBUZ migrations");
  assert.ok(exportStep >= 0 && backupStep > exportStep && applyStep > backupStep);
});

test("migration post-check verifies both records and every table/index", () => {
  for (const name of [
    "supra_agent_messages", "experience_missions", "experience_evidence",
    "idx_supra_agent_messages_scope", "idx_experience_missions_tenant_status",
    "idx_experience_missions_owner", "idx_experience_evidence_scope"
  ]) assert.ok(workflow.includes(name), "missing post-migration check for " + name);
  assert.match(workflow, /both approved migrations are already recorded/);
});

test("Preview Worker config binds the dedicated TRACE bucket and deployment verifies EU resources", () => {
  assert.match(generator, /binding: "TRACE_EVIDENCE"/);
  assert.match(generator, /belybuz-trace-evidence-preview-eu/);
  assert.match(deploy, /belybuz-trace-evidence-preview-eu/);
  assert.match(deploy, /Verify all isolated Preview R2 buckets and EU jurisdiction/);
  assert.match(deploy, /Deploy ONLY the isolated Preview Worker/);
  assert.doesNotMatch(deploy, /prochelia-api"$/m);
});
