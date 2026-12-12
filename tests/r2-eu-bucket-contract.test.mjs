import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const canonicalBucket = "belybuz-preview-backups-eu";
const legacyBucket = "prochelia-preview-backups-eu-locked";

const workflowPaths = [
  "../.github/workflows/provision-preview-r2-eu.yml",
  "../.github/workflows/backup-preview-d1-to-r2-eu.yml",
  "../.github/workflows/apply-preview-d1-migrations.yml",
  "../.github/workflows/restore-preview-r2-backup-isolated-test.yml"
];

test("all Preview R2 lifecycle workflows share one canonical EU bucket contract", async () => {
  const workflows = await Promise.all(
    workflowPaths.map(path => readFile(new URL(path, import.meta.url), "utf8"))
  );

  for (const [index, workflow] of workflows.entries()) {
    assert.ok(
      workflow.includes(canonicalBucket),
      `workflow ${workflowPaths[index]} must use the canonical bucket`
    );
    assert.ok(
      !workflow.includes(legacyBucket),
      `workflow ${workflowPaths[index]} must not retain the legacy bucket`
    );
    assert.match(workflow, /cf-r2-jurisdiction: eu/);
    assert.match(workflow, /jurisdiction == "eu"/);
  }
});
