import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const config = JSON.parse(readFileSync(new URL("../wrangler.e2e-preview.jsonc", import.meta.url), "utf8"));
const workflow = readFileSync(new URL("../.github/workflows/bootstrap-isolated-e2e-d1.yml", import.meta.url), "utf8");

test("E2E config binds only to the dedicated isolated EU D1", () => {
  assert.equal(config.name, "belybuz-api-e2e-preview");
  assert.equal(config.vars.APP_ENV, "preview");
  assert.equal(config.d1_databases.length, 1);
  assert.deepEqual(config.d1_databases[0], {
    binding: "DB",
    database_name: "belybuz-e2e-isolated-eu",
    database_id: "2367e26d-10b6-4766-8bce-2eb498327f93",
    migrations_dir: "migrations-preview-canonical"
  });
  assert.doesNotMatch(JSON.stringify(config), /04f52830-ef5a-4f17-a640-42bbc2381bba|e3cf167c-37e1-4d72-9ac6-b3e27c14b97f|55057609-8c35-4d11-a350-49faf24266a0/);
});

test("migration workflow is branch-pinned, manually gated and isolated", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /APPLY_ISOLATED_BELYBUZ_E2E_D1_ONLY/);
  assert.match(workflow, /refs\/heads\/belybuz\/e2e-isolated-d1-bootstrap-20261214/);
  assert.match(workflow, /BELYBUZ_E2E_CLOUDFLARE_API_TOKEN/);
  assert.match(workflow, /2367e26d-10b6-4766-8bce-2eb498327f93/);
  assert.match(workflow, /includes\(d\.database_id\)/);
  for (const forbiddenId of [
    "04f52830-ef5a-4f17-a640-42bbc2381bba",
    "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f",
    "55057609-8c35-4d11-a350-49faf24266a0"
  ]) assert.ok(workflow.includes(forbiddenId), `workflow must explicitly forbid ${forbiddenId}`);
});
