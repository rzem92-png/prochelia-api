import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/deploy-preview-worker.yml", import.meta.url), "utf8");
const config = JSON.parse(await readFile(new URL("../wrangler.preview.jsonc", import.meta.url), "utf8"));

test("Preview Worker deployment is manually gated and main-only", () => {
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /DEPLOY_PREVIEW_WORKER_ONLY/);
});

test("Preview Worker has a distinct name and binds only to the EU Preview D1", () => {
  assert.equal(config.name, "prochelia-api-preview");
  assert.equal(config.workers_dev, true);
  assert.equal(config.ai.binding, "AI");
  assert.equal(config.vars.APP_ENV, "preview");
  assert.equal(config.vars.BELYBUZ_HOME_SERVICES_ENABLED, "false");
  assert.equal(config.r2_buckets.length, 2);
  assert.ok(config.r2_buckets.some(x => x.binding === "BACKUP_BUCKET" && x.bucket_name === "prochelia-preview-backups-eu-locked" && x.jurisdiction === "eu"));
  assert.ok(config.r2_buckets.some(x => x.binding === "HOME_SERVICE_EVIDENCE" && x.bucket_name === "belybuz-home-services-evidence-preview-eu" && x.jurisdiction === "eu"));
  assert.equal(config.d1_databases.length, 1);
  assert.equal(config.d1_databases[0].binding, "DB");
  assert.equal(config.d1_databases[0].database_name, "prochelia-preview-eu-2026-11-17");
  assert.equal(config.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
  assert.notEqual(config.d1_databases[0].database_id, "04f52830-ef5a-4f17-a640-42bbc2381bba");
  assert.doesNotMatch(workflow, /wrangler\.jsonc/);
});

test("Preview Worker deploy has no Production routes or custom domains", () => {
  assert.doesNotMatch(JSON.stringify(config), /routes|custom_domain|route/);
  assert.match(workflow, /npx --yes wrangler@4 deploy --config wrangler\.preview\.jsonc/);
});
