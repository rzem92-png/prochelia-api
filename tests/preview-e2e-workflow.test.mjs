import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/preview-directory-e2e-acceptance.yml", import.meta.url), "utf8");

test("Preview E2E is gated by explicit confirmation or a successful isolated Preview deployment", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /RUN_PREVIEW_DIRECTORY_E2E/);
  assert.match(workflow, /workflow_run:/);
  assert.match(workflow, /github\.event\.workflow_run\.conclusion == 'success'/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
});

test("Preview E2E pins its own D1, Worker and Pages deployment", () => {
  assert.match(workflow, /PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /PAGES_DEPLOYMENT_ID: 83a36d32-4880-4417-a684-f9247e42debf/);
  assert.match(workflow, /PAGES_PREVIEW_URL: https:\/\/83a36d32\.prochelia\.pages\.dev/);
  assert.match(workflow, /prochelia-api-preview/);
  assert.match(workflow, /3846562300e97a1816b2aa7e317448449270c2bc/);
  assert.match(workflow, /--arg commit "3846562300e97a1816b2aa7e317448449270c2bc"/);
  assert.doesNotMatch(workflow, /PREVIEW_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba/);
});

test("Pages binding mismatch diagnostics expose only non-secret deployment metadata", () => {
  const marker = "Safe metadata diagnostic follows.";
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, "safe mismatch diagnostic must exist");
  const block = workflow.slice(start, workflow.indexOf("exit 1", start));
  for (const field of ["environment", "uses_functions", "d1_database_id", "worker_service", "commit_hash"]) {
    assert.match(block, new RegExp(field));
  }
  assert.doesNotMatch(block, /CLOUDFLARE_API_TOKEN|Authorization|Bearer/);
});

test("Preview E2E synthetic fixtures establish active tenant membership and resource links", () => {
  assert.match(workflow, /INSERT INTO organizations \(id,legal_name,display_name,country_code,status,created_by_user_id\) VALUES/);
  assert.match(workflow, /INSERT INTO organization_memberships \(id,organization_id,user_id,role,status,invited_by_user_id,activated_at\) VALUES/);
  assert.match(workflow, /q\('OWNER'\), q\('active'\), q\(managerId\)/);
  assert.match(workflow, /INSERT INTO organization_resource_links \(id,organization_id,resource_type,resource_id,status,linked_by_user_id\) VALUES/);
  assert.match(workflow, /resourceLinkValues/);
});

test("Preview E2E synthetic users provide every required users field, including password_hash", () => {
  assert.match(workflow, /INSERT INTO users \(id,role,email,first_name,last_name,status,password_hash\) VALUES/);
  assert.match(workflow, /q\('active'\),q\(hash\(randomBytes\(48\)\.toString\('base64url'\)\)\)/);
});

test("Synthetic Preview E2E fixtures are cleaned up and cleanup is verified", () => {
  assert.match(workflow, /Generate synthetic test fixtures and guaranteed cleanup SQL/);
  assert.match(workflow, /Always remove synthetic Preview fixtures and verify cleanup/);
  assert.match(workflow, /DELETE FROM organization_resource_links/);
  assert.match(workflow, /DELETE FROM organization_memberships/);
  assert.match(workflow, /DELETE FROM organizations/);
  assert.match(workflow, /resource_links == 0/);
  assert.match(workflow, /memberships == 0/);
  assert.match(workflow, /organizations == 0/);
  assert.match(workflow, /all synthetic Preview test rows and sessions removed/);
});


test("Preview directory acceptance exercises the Pages BFF to Worker path and deterministic synthetic ordering", () => {
  assert.match(workflow, /const base = process\.env\.PAGES_PREVIEW_URL/);
  assert.match(workflow, /'x-belybuz-organization-id': prefix \+ 'organization'/);
  assert.match(workflow, /83a36d32\.prochelia\.pages\.dev/);
  assert.doesNotMatch(workflow, /const base = 'https:\/\/prochelia-api-preview\.rzem92\.workers\.dev'/);
  assert.match(workflow, /created_at,updated_at/);
  assert.match(workflow, /E2E_CLIENT_OFFSET=0/);
  assert.match(workflow, /E2E_INTERVENANT_OFFSET=0/);
  assert.match(workflow, /printf 'E2E_CLIENT_OFFSET=0\\nE2E_INTERVENANT_OFFSET=0\\n'/);
  assert.ok(!workflow.includes("SELECT (SELECT COUNT(*) FROM clients)"));
  assert.match(workflow, /9999-12-31 23:59:59/);
  assert.match(workflow, /offset=not-a-number/);
  assert.doesNotMatch(workflow, /offset=50001/);
});
