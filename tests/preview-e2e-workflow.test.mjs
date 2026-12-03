import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/preview-directory-e2e-acceptance.yml", import.meta.url), "utf8");

test("Preview directory E2E is an unconditional hard stop", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /HARD STOP/);
  assert.match(workflow, /exit 1/);
  assert.doesNotMatch(workflow, /workflow_run:|secrets\.|wrangler|curl\s|d1 execute|aws s3|fetch\(/i);
  assert.doesNotMatch(workflow, /^\s*if:\s/m);
});

test("Preview directory E2E cannot seed or clean remote D1 fixtures", () => {
  assert.match(workflow, /no remote reads or writes are permitted/);
  assert.doesNotMatch(workflow, /PREVIEW_DB_ID|PREVIEW_DB_NAME|INSERT INTO|DELETE FROM|CLOUDFLARE_API_TOKEN/);
});
