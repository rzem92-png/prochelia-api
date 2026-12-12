import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/apply-preview-d1-migrations.yml", import.meta.url), "utf8");

test("Preview D1 migration workflow is a manual unconditional hard stop", () => {
  assert.match(workflow, /HARD STOP/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /migration-hard-stop:/);
  assert.match(workflow, /exit 1/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
});

test("Disabled Preview migration workflow loads no credentials and performs no remote operation", () => {
  for (const forbidden of [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "BACKUP_ENCRYPTION_KEY",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "secrets.",
    "wrangler",
    "api.cloudflare.com",
    "cloudflarestorage.com",
    "--remote",
    "d1 migrations apply",
    "d1 export",
    "aws s3",
    "d1 execute"
  ]) assert.doesNotMatch(workflow, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  assert.doesNotMatch(workflow, /schedule:/);
});
