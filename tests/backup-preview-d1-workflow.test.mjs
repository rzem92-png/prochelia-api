import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");

test("scheduled Preview D1 backup checks out the repository before Wrangler reads its config", () => {
  const checkout = workflow.indexOf("actions/checkout@v4");
  const exportStep = workflow.indexOf("wrangler@4 d1 export");
  assert.ok(checkout >= 0, "repository checkout must be present");
  assert.ok(exportStep > checkout, "checkout must precede the remote export");
  assert.match(workflow, /persist-credentials:\s*false/);
});

test("Preview D1 backup keeps the export target pinned and fail-closed", () => {
  assert.match(workflow, /DB_NAME: prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /wrangler\.preview-migrations\.jsonc/);
  assert.match(workflow, /test -s "\$RUNNER_TEMP\/prochelia-backup\/prochelia-preview\.sql"/);
});
