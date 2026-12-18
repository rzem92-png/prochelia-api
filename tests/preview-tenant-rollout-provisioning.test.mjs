import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/belybuz-preview-tenant-rollout.yml", import.meta.url), "utf8");

test("tenant rollout remains manual, branch-scoped and requires its exact confirmation", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /github\\.ref == 'refs\\/heads\\/belybuz\\/tenant-nullable-schema-20261213'/);
  assert.match(workflow, /inputs\\.confirm_operation == 'BELYBUZ_PREVIEW_TENANT_ROLLOUT'/);
});

test("R2 bucket checks are explicit EU GET-only preflights and never provision a bucket", () => {
  const r2Lines = workflow.split("\\n").filter(line => line.includes("/r2/buckets/"));
  assert.equal(r2Lines.length, 2, "expected exactly two R2 bucket preflight requests");
  for (const line of r2Lines) {
    assert.match(line, /curl --fail --silent --show-error/);
    assert.match(line, /cf-r2-jurisdiction: eu/);
    assert.doesNotMatch(line, /-X POST|-X PUT|-X DELETE/);
  }
  assert.match(workflow, /\\.result\\.jurisdiction == "eu"/);
  assert.doesNotMatch(workflow, /r2 bucket create|r2\\/buckets[^\\n]*-X POST/i);
});

test("POST requests in this workflow are scoped to D1 query endpoints, not R2 bucket creation", () => {
  const postLines = workflow.split("\\n").filter(line => line.includes("-X POST"));
  assert.equal(postLines.length, 3, "expected only the three D1 read/query API calls");
  assert.ok(postLines.every((line, index) => {
    const next = workflow.split("\\n")[workflow.split("\\n").indexOf(line) + 1] || "";
    return next.includes("/d1/database/$EXPECTED_DB_ID/query");
  }), "every POST must target the D1 query endpoint");
});
