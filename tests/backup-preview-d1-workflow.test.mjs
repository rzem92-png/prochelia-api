import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("scheduled Preview D1 backup checks out the exact workflow commit before using repository config", async () => {
  const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");
  const checkout = workflow.indexOf("Checkout exact workflow commit before reading repository configuration");
  const wrangler = workflow.indexOf("wrangler@4 d1 export");
  assert.notEqual(checkout, -1, "checkout step must exist");
  assert.notEqual(wrangler, -1, "remote D1 export must exist");
  assert.ok(checkout < wrangler, "checkout must precede remote D1 export");
  assert.ok(workflow.includes("uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09"));
  assert.ok(workflow.includes("ref: ${{ github.sha }}"));
  assert.ok(workflow.includes("persist-credentials: false"));
  assert.ok(workflow.includes("--config wrangler.preview-migrations.jsonc"));
  assert.ok(workflow.includes("DB_ID:"));
  assert.ok(workflow.includes("$DB_ID"));
  assert.ok(workflow.includes("e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"));
  assert.ok(!workflow.includes("wrangler.jsonc"));
});
