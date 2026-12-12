import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1-to-r2-eu.yml", import.meta.url), "utf8");

test("Preview R2 backup workflow is a manual unconditional hard stop", () => {
  assert.match(workflow, /HARD STOP/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /backup-hard-stop:/);
  assert.match(workflow, /exit 1/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
});

test("Disabled backup workflow loads no credentials and performs no remote or storage operation", () => {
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
    "d1 export",
    "aws s3",
    "r2 bucket create"
  ]) assert.doesNotMatch(workflow, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `disabled workflow must not contain: ${forbidden}`);
});

test("Hard stop records stale source pin, snapshot consistency, bucket mismatch and reactivation gates", () => {
  for (const evidence of [
    "1fc258c9c8d25e5e7b89241504218bf102afbf27",
    "37 SQL files",
    "transactionally consistent point-in-time snapshot",
    "provisioning, backup, restore",
    "EU jurisdiction",
    "isolated restoration",
    "explicit human approval"
  ]) assert.ok(workflow.includes(evidence), `missing hard-stop evidence: ${evidence}`);
});
