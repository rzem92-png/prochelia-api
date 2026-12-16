import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/preview-directory-e2e-acceptance.yml", import.meta.url), "utf8");

test("legacy shared-Preview E2E is retired and fails closed", () => {
  assert.match(workflow, /RETIRED legacy shared-Preview E2E/);
  assert.match(workflow, /ACKNOWLEDGE_RETIRED_PREVIEW_E2E/);
  assert.match(workflow, /RETIRED: this legacy workflow wrote synthetic users, sessions, clients and intervenants into the shared API Preview D1/);
  assert.match(workflow, /exit 1/);
});

test("retired workflow cannot seed or call a deployed Preview service", () => {
  for (const forbidden of [
    "PREVIEW_DB_ID",
    "CLOUDFLARE_API_TOKEN",
    "wrangler",
    "INSERT INTO users",
    "INSERT INTO sessions",
    "prochelia-api-preview.rzem92.workers.dev",
    "workflow_run:"
  ]) {
    assert.equal(workflow.includes(forbidden), false, `retired workflow must not contain ${forbidden}`);
  }
});
