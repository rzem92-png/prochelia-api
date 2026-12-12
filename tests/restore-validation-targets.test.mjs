import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../.github/workflows/", import.meta.url);
const [restoreV2, restoreScheduled, compare] = await Promise.all([
  readFile(new URL("verify-restore-v2-integrity.yml", root), "utf8"),
  readFile(new URL("verify-restored-d1-test.yml", root), "utf8"),
  readFile(new URL("compare-preview-test-d1-readonly.yml", root), "utf8")
]);

const restoreName = "prochelia-r2-restore-validation-2026-11-18";
const restoreId = "6b9a2659-53b7-499a-a53c-eeae64166508";
const previewName = "prochelia-preview-eu-2026-11-17";
const previewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";

test("restore verification workflows target the populated EU restore-validation database", () => {
  for (const workflow of [restoreV2, restoreScheduled]) {
    assert.ok(workflow.includes(restoreName));
    assert.ok(workflow.includes(restoreId));
    assert.ok(workflow.includes('jurisdiction == "eu"') || workflow.includes('jurisdiction=="eu"'));
    assert.ok(workflow.includes("PRAGMA quick_check"));
    assert.ok(workflow.includes("PRAGMA quick_check"));
  }
  assert.ok(restoreV2.includes("PRAGMA foreign_key_check"));
  }
});

test("read-only Preview comparison targets the exact EU Preview and restore databases", () => {
  assert.ok(compare.includes(previewName));
  assert.ok(compare.includes(previewId));
  assert.ok(compare.includes(restoreName));
  assert.ok(compare.includes(restoreId));
  assert.ok(compare.includes('jurisdiction == "eu"'));
  assert.ok(compare.includes("SELECT id, name FROM d1_migrations ORDER BY id;"));
  assert.ok(compare.includes("migration-ledger-diff.txt"));
});

test("all restore audit SQL is read-only and no workflow applies migrations", () => {
  for (const workflow of [restoreV2, restoreScheduled, compare]) {
    assert.doesNotMatch(workflow, /\b(?:INSERT\s+INTO|UPDATE\s+\w+|DELETE\s+FROM|DROP\s+TABLE|ALTER\s+TABLE|CREATE\s+TABLE|REPLACE\s+INTO)\b/i);
    assert.doesNotMatch(workflow, /d1 migrations apply|wrangler\s+d1\s+migrations\s+apply/i);
    assert.ok(workflow.includes("workflow_dispatch:"));
  }
});
