import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/deploy-preview-worker-manual.yml", import.meta.url), "utf8");
const generator = await readFile(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url), "utf8");

test("Preview deployment is manually dispatched but unconditionally fail-closed", () => {
  assert.match(workflow, /HARD STOP/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /preview-deploy-hard-stop:/);
  assert.match(workflow, /exit 1/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
});

test("Deployment hard stop documents the exact provisioning-versus-binding bucket mismatch", () => {
  assert.match(workflow, /prochelia-preview-backups-eu-locked/);
  assert.match(workflow, /prochelia-preview-backups-eu-v2/);
  assert.match(workflow, /default-jurisdiction/);
  assert.match(workflow, /consistent snapshot/);
  assert.match(workflow, /explicit human approval/);
});

test("Disabled deployment loads no credentials and performs no build, API, migration or storage action", () => {
  for (const forbidden of [
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "wrangler@4",
    "wrangler deploy",
    "api.cloudflare.com",
    "cloudflarestorage.com",
    "d1 migrations apply",
    "deploy --config",
    "--dry-run"
  ]) assert.doesNotMatch(workflow, new RegExp(forbidden.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), `disabled workflow must not contain: ${forbidden}`);
});

test("Dormant config generator remains explicitly identifiable for future reconciliation", () => {
  assert.match(generator, /prochelia-preview-backups-eu-v2/);
  assert.match(generator, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(generator, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
});
