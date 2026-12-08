import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");

test("Scheduled Preview backup checks out the repository before reading its migration config", () => {
  const checkout = workflow.indexOf("uses: actions/checkout@");
  const exportStep = workflow.indexOf("Exporter uniquement la D1 de préproduction");
  assert.ok(checkout >= 0 && exportStep > checkout);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /wrangler\.preview-migrations\.jsonc/);
});

test("Scheduled backup is pinned to the exact EU Preview D1 and rejects Production", () => {
  assert.match(workflow, /DB_NAME: prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /DB_ID.*!=.*FORBIDDEN|DB_ID.*EXPECTED/);
  assert.match(workflow, /\.jurisdiction\\s*\\/\\//);
  assert.match(workflow, /!= "eu"/);
  assert.doesNotMatch(workflow, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
});

test("Scheduled backup encrypts the Preview export and verifies the decrypted checksum before publication", () => {
  const exportStep = workflow.indexOf("Exporter uniquement la D1 de préproduction");
  const encryptStep = workflow.indexOf("Chiffrer et vérifier l'export");
  const publishStep = workflow.indexOf("Publier uniquement l'archive chiffrée");
  assert.ok(exportStep >= 0 && encryptStep > exportStep && publishStep > encryptStep);
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /gpg .*--decrypt/);
  assert.match(workflow, /test "\$expected" = "\$actual"/);
  assert.match(workflow, /prochelia-preview\.sql\.gpg/);
  assert.doesNotMatch(workflow, /path:\s*\|\s*\$\{\{ runner\.temp \}\}\/prochelia-backup\/prochelia-preview\.sql\s*$/m);
});
