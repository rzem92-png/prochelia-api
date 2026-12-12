import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflows = [
  ".github/workflows/apply-preview-d1-migrations.yml",
  ".github/workflows/backup-preview-d1-to-r2-eu.yml",
  ".github/workflows/backup-preview-d1.yml",
  ".github/workflows/backup-production-d1-to-r2.yml",
  ".github/workflows/restore-preview-d1-test.yml",
  ".github/workflows/restore-preview-d1-test-v2.yml",
  ".github/workflows/restore-preview-r2-backup-isolated-test.yml",
  ".github/workflows/restore-production-backup-isolated-test.yml"
];

const contents = await Promise.all(workflows.map((path) =>
  readFile(new URL("../" + path, import.meta.url), "utf8")
));

test("all remote D1 migration, backup and restore runbooks are manual hard stops", () => {
  for (let index = 0; index < workflows.length; index += 1) {
    const path = workflows[index];
    const workflow = contents[index];
    assert.ok(workflow.includes("HARD STOP"), path + " must be explicitly disabled");
    assert.ok(workflow.includes("workflow_dispatch:"), path + " must not run on a schedule");
    assert.ok(workflow.includes("exit 1"), path + " must fail closed");
    assert.ok(!workflow.includes("schedule:"), path + " must not have a scheduled trigger");
  }
});

test("disabled remote D1 and R2 workflows load no credentials and invoke no remote tools", () => {
  const forbidden = [
    "secrets.",
    "CLOUDFLARE_API_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "BACKUP_ENCRYPTION_KEY",
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "wrangler",
    "api.cloudflare.com",
    "cloudflarestorage.com",
    "--remote",
    "d1 export",
    "d1 execute",
    "d1 migrations apply",
    "aws s3",
    "r2 bucket create"
  ];
  for (let index = 0; index < workflows.length; index += 1) {
    for (const token of forbidden) {
      assert.ok(!contents[index].toLowerCase().includes(token.toLowerCase()),
        workflows[index] + " still contains remote capability: " + token);
    }
  }
});
