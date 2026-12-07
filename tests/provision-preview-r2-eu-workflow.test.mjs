import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/provision-preview-r2-eu.yml", import.meta.url), "utf8");

test("R2 provisioning is manual, exact-confirmation gated and restricted to main", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /inputs\.confirmation == 'CREATE_PREVIEW_R2_EU_ONLY'/);
  assert.match(workflow, /permissions:\s*\n\s+contents:\s+read/);
});

test("R2 provisioning uses the dedicated bucket and explicit EU jurisdiction header", () => {
  assert.match(workflow, /prochelia-preview-backups-eu-v2/);
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /locationHint.*weur/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /refusing to create or alter anything/);
});

test("R2 provisioning never deploys, migrates, or changes Production", () => {
  assert.doesNotMatch(workflow, /wrangler.*deploy/);
  assert.doesNotMatch(workflow, /d1 migrations apply/);
  assert.doesNotMatch(workflow, /stripe/i);
  assert.match(workflow, /No Worker deployment, D1 migration, Production change/);
});
