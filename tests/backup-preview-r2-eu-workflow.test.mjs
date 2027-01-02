import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1-to-r2-eu.yml", import.meta.url), "utf8");
const backupOnlyWorkflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");

test("Preview R2 backup is manually gated to main and pinned to the reviewed EU Preview D1 config", () => {
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /inputs\.confirm_preview_backup == 'BACKUP_PREVIEW_TO_R2_EU'/);
  assert.match(workflow, /ref: 1fc258c9c8d25e5e7b89241504218bf102afbf27/);
  assert.match(workflow, /clean="\\n"\.join/);
  assert.ok(workflow.includes("grep -Fq \"$EXPECTED_ACCOUNT_ID\""));
  assert.ok(workflow.includes("PASS: Wrangler authenticated to the expected Cloudflare account."));
  assert.match(workflow, /wrangler\.preview-migrations\.jsonc/);
  assert.match(workflow, /prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /R2_BUCKET: prochelia-preview-backups-eu-locked/);
  assert.match(workflow, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
});

test("Cloudflare token normalization strips actual CR and LF characters without deleting token characters", () => {
  const lines = workflow.split("\n").filter(line => line.includes("tr -d"));
  assert.equal(lines.length, 2);
  const expected = "tr -d '" + String.fromCharCode(92) + "r" + String.fromCharCode(92) + "n'";
  for (const line of lines) assert.ok(line.includes(expected), line);
});

test("Preview R2 backup pins third-party actions to immutable SHAs", () => {
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
});

test("Preview R2 backup verifies both exact resources are EU before export", () => {
  const guard = workflow.indexOf("Verify exact EU R2 bucket and Preview D1 jurisdiction before export");
  const exportStep = workflow.indexOf("Export preview D1 (read-only)");
  assert.ok(guard >= 0 && exportStep > guard);
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /\.result\.uuid == \$id and \.result\.name == \$name and \.result\.jurisdiction == "eu"/);
  assert.match(workflow, /prochelia-preview-backups-eu-locked/);
  assert.match(workflow, /r2\/buckets\/\$R2_BUCKET\/lock/);
  assert.match(workflow, /preview-d1\//);
  assert.match(workflow, /maxAgeSeconds >= 7776000/);
  assert.match(workflow, /Require 90-day Object Lock for Preview backup prefix before export/);
  assert.match(workflow, /refusing backup and export/);
  assert.match(workflow, /f2a79e9fa41566a8ec80fb24c02c60eb\.eu\.r2\.cloudflarestorage\.com/);
});

test("Preview backup is encrypted, round-trip verified and cannot mutate D1 or Production", () => {
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /sqlite3 .*PRAGMA integrity_check/);
  assert.match(workflow, /PRAGMA foreign_key_check/);
  assert.ok(workflow.includes("roundtrip-validation.sqlite"));
  assert.match(workflow, /roundtrip_foreign_keys/);
  assert.match(workflow, /sha256/);
  assert.match(workflow, /Download backup and verify encryption\/checksum/);
  assert.doesNotMatch(workflow, /d1 migrations apply/);
  assert.doesNotMatch(workflow, /wrangler@4 deploy/);
});

test("Preview backup token assignments close the command substitution and quoted value", () => {
  const lines = workflow.split("\n").filter(line => line.includes("token=" + String.fromCharCode(34) + "$(printf"));
  assert.equal(lines.length, 2);
  for (const line of lines) assert.ok(line.endsWith(")\""), line);
});

test("backup-preview-d1 is manually gated, Preview-only, EU-locked, encrypted and read-only", () => {
  assert.ok(backupOnlyWorkflow.includes("workflow_dispatch:"));
  assert.ok(backupOnlyWorkflow.includes('cron: "17 3 * * *"'), "daily 03:17 UTC backup schedule must be preserved");
  assert.ok(backupOnlyWorkflow.includes("github.event_name == 'schedule' || inputs.confirm_preview == 'BACKUP_PREVIEW_ONLY'"), "scheduled and manually confirmed backups must both be allowed");
  assert.ok(backupOnlyWorkflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(backupOnlyWorkflow.includes("inputs.confirm_preview == 'BACKUP_PREVIEW_ONLY'"));
  for (const secret of ["CLOUDFLARE_API_TOKEN", "BACKUP_ENCRYPTION_KEY", "R2_EU_ACCESS_KEY_ID", "R2_EU_SECRET_ACCESS_KEY"]) {
    assert.ok(backupOnlyWorkflow.includes(secret), "missing required secret " + secret);
  }
  for (const marker of [
    "prochelia-preview-eu-2026-11-17",
    "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f",
    "FORBIDDEN_PRODUCTION_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba",
    'test "$DB_ID" != "$FORBIDDEN_PRODUCTION_DB_ID"',
    "prochelia-preview-backups-eu-locked",
    'jurisdiction == "eu"',
    "maxAgeSeconds >= 7776000",
    "--cipher-algo AES256",
    "sha256sum",
    "PRAGMA integrity_check",
    "PRAGMA foreign_key_check",
    "roundtrip.gpg",
    "awscli==1.46.3",
    "actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683",
    "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020",
    "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02"
  ]) assert.ok(backupOnlyWorkflow.includes(marker), "missing workflow contract marker: " + marker);
  assert.doesNotMatch(backupOnlyWorkflow, /d1 migrations apply/i);
  assert.doesNotMatch(backupOnlyWorkflow, /d1 execute/i);
  assert.doesNotMatch(backupOnlyWorkflow, /wrangler@4 deploy/i);
});
