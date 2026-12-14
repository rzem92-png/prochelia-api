import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/backup-preview-d1.yml", import.meta.url), "utf8");

test("scheduled Preview D1 backup checks out repository before reading Wrangler config", () => {
  const checkout = workflow.indexOf("actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09");
  const secretGuard = workflow.indexOf("Vérifier les secrets requis et la cible Cloudflare");
  const exportStep = workflow.indexOf("wrangler@4 d1 export");
  assert.ok(checkout >= 0, "pinned checkout action must be present");
  assert.ok(secretGuard > checkout, "checkout must precede repository-dependent steps");
  assert.ok(exportStep > checkout, "checkout must precede the Wrangler export");
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /wrangler\.preview-migrations\.jsonc/);
});

test("scheduled backup remains constrained to the exact Preview D1 and encrypted artifact", () => {
  assert.match(workflow, /DB_NAME: prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /DB_NAME.*prochelia-preview-eu-2026-11-17.*DB_ID.*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/s);
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /actions\/upload-artifact@v6/);
  assert.doesNotMatch(workflow, /wrangler@4 deploy|d1 migrations apply|aws s3 cp/);
});

test("scheduled backup suppresses and redacts short-lived Wrangler export URLs", () => {
  const exportStep = workflow.slice(
    workflow.indexOf("Exporter uniquement la D1 de préproduction"),
    workflow.indexOf("Chiffrer et vérifier l'export")
  );
  assert.ok(exportStep.includes("wrangler-export.log"));
  assert.ok(exportStep.includes('> "$export_log" 2>&1'));
  assert.ok(exportStep.includes("sensitive Wrangler output was suppressed"));
  assert.ok(exportStep.includes("sed -E 's#https?://[^[:space:]]+#<redacted-url>#g'"));
});
