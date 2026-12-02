import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const TARGET = "belybuz-preview-backups-eu-v2";
const LEGACY = "prochelia-preview-backups-eu-v2";
const files = [
  "scripts/generate-preview-wrangler-config.mjs",
  ".github/workflows/provision-preview-r2-eu.yml",
  ".github/workflows/backup-preview-d1-to-r2-eu.yml",
  ".github/workflows/apply-preview-d1-migrations.yml",
  ".github/workflows/restore-preview-r2-backup-isolated-test.yml",
  ".github/workflows/deploy-preview-worker-manual.yml",
];

test("Preview R2 provisioning, binding generator, backup, migration, restore and deploy share one canonical bucket", async () => {
  const contents = await Promise.all(files.map(path => readFile(new URL("../" + path, import.meta.url), "utf8")));
  for (const [i, source] of contents.entries()) {
    assert.ok(source.includes(TARGET), `missing canonical R2 target in ${files[i]}`);
    assert.ok(!source.includes(LEGACY), `legacy R2 target remains in ${files[i]}`);
  }
  assert.match(contents[0], /jurisdiction:\s*"eu"/);
  assert.match(contents[0], /redact_query_string:\s*true/);
  assert.match(contents[0], /invocation_logs:\s*false/);
  for (const workflow of contents.slice(1)) {
    assert.match(workflow, /cf-r2-jurisdiction: eu/);
    assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  }
});
