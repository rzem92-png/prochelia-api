import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");

test("scheduled Preview D1 backup checks out the repository before Wrangler reads its pinned config", () => {
  const checkout = workflow.indexOf("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09");
  const exportStep = workflow.indexOf("wrangler@4 d1 export");
  assert.ok(checkout >= 0, "immutable actions/checkout v5 reference is required");
  assert.ok(exportStep > checkout, "repository checkout must precede Wrangler D1 export");
  assert.match(workflow.slice(checkout, exportStep), /persist-credentials: false/);
  assert.match(workflow, /wrangler\.preview-migrations\.jsonc/);
  assert.match(workflow, /prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
});
