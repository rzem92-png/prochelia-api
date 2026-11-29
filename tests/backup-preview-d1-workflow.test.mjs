import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");

test("Preview D1 backup workflow checks out repository before Wrangler config use", () => {
  const checkout = workflow.indexOf("actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683");
  const exportStep = workflow.indexOf("wrangler@4 d1 export");
  assert.ok(checkout >= 0, "repository checkout must be present");
  assert.ok(exportStep > checkout, "checkout must precede Wrangler export");
  assert.match(workflow, /uses:\s*actions\/checkout@11bd71901bbe5b1630ceea73d27597364c9af683\s+# v4\.2\.2/);\n  assert.match(workflow, /persist-credentials:\s*false/);
  assert.match(workflow, /--config wrangler\.preview-migrations\.jsonc/);
});

test("Preview backup is hard-bound to exact Preview database and refuses Production", () => {
  assert.match(workflow, /DB_NAME:\s*prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /DB_ID:\s*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /Garde-fou : la cible n'est pas la D1 de préproduction attendue/);
  assert.match(workflow, /eu_jurisdiction/);
  assert.doesNotMatch(workflow, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
});

test("Backup encrypts export, verifies decrypt integrity and publishes encrypted artifact only", () => {
  assert.match(workflow, /--symmetric --cipher-algo AES256/);
  assert.match(workflow, /expected=.*sha256sum/);
  assert.match(workflow, /actual=.*sha256sum/);
  assert.match(workflow, /test "\$expected" = "\$actual"/);
  assert.match(workflow, /rm -f "\$plaintext"/);
  assert.match(workflow, /prochelia-preview\.sql\.gpg/);
  assert.match(workflow, /retention-days:\s*7/);
});
