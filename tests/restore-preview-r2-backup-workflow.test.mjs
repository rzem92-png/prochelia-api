import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/restore-preview-r2-backup-isolated-test.yml", import.meta.url), "utf8");

test("Preview R2 restore workflow is a manual unconditional hard stop", () => {
  assert.match(workflow, /HARD STOP/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /restore-hard-stop:/);
  assert.match(workflow, /exit 1/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
});

test("Disabled restore workflow loads no credentials and performs no remote or storage operation", () => {
  for (const forbidden of [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "BACKUP_ENCRYPTION_KEY",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "wrangler",
    "api.cloudflare.com",
    "cloudflarestorage.com",
    "--remote",
    "aws s3",
    "d1 execute"
  ]) assert.doesNotMatch(workflow, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `disabled workflow must not contain: ${forbidden}`);
});

test("Restore hard stop requires provenance, EU resource identity, integrity and human approval", () => {
  for (const evidence of [
    "transactionally consistent snapshot",
    "different R2 bucket names",
    "signed, immutable provenance manifest",
    "EU jurisdiction",
    "production-deny list",
    "foreign_key_check",
    "explicit human approval"
  ]) assert.ok(workflow.includes(evidence), `missing hard-stop evidence: ${evidence}`);
});
