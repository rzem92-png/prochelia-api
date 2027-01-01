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
  assert.match(workflow, /github\.ref == 'refs\/heads\/belybuz\/e2e-pin-latest-pages-preview-20261226'/);
  assert.match(workflow, /github\.event\.workflow_run\.head_branch == 'main'/);
});

test("Preview E2E pins the isolated D1 and discovers the current Pages deployment dynamically", () => {
  assert.match(workflow, /PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /PAGES_PREVIEW_BRANCH: belybuz\/i18n-coverage-truth-20261226/);
  assert.match(workflow, /deployments\?env=preview&page=\$page&per_page=10/);
  assert.match(workflow, /deployment_trigger\.metadata\.branch == \$branch/);
  assert.match(workflow, /latest_stage\.status == "success"/);
  assert.match(workflow, /PAGES_PREVIEW_COMMIT=%s/);
  assert.match(workflow, /\.result\.services\.PROCHELIA_API\.service == \$worker/);
  assert.match(workflow, /PAGES_PREVIEW_URL=%s/);
  assert.doesNotMatch(workflow, /PAGES_DEPLOYMENT_ID/);
  assert.doesNotMatch(workflow, /\.result\.d1_databases\.DB\.id/);
  assert.doesNotMatch(workflow, /PREVIEW_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba/);
});

test("Pages deployment discovery paginates safely within Cloudflare per_page limits", () => {
  assert.ok(workflow.includes("per_page=25"));
  assert.ok(workflow.includes("page=$page"));
  assert.ok(workflow.includes("bounded 200-page scan"));
});

test("Pages binding mismatch diagnostics expose only non-secret deployment metadata", () => {
  const marker = "Safe metadata diagnostic follows.";
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, "safe mismatch diagnostic must exist");
  const block = workflow.slice(start, workflow.indexOf("exit 1", start));
  for (const field of ["environment", "uses_functions", "worker_service", "commit_hash"]) {
    assert.match(block, new RegExp(field));
  }
  assert.doesNotMatch(block, /CLOUDFLARE_API_TOKEN|Authorization|Bearer/);
});

test("Preview E2E synthetic users provide every required users field, including password_hash", () => {
  assert.match(workflow, /INSERT INTO users \(id,role,email,first_name,last_name,status,password_hash\) VALUES/);
  assert.match(workflow, /q\('active'\),q\(hash\(randomBytes\(48\)\.toString\('base64url'\)\)\)/);
});

test("Synthetic Preview E2E fixtures are cleaned up and cleanup is verified", () => {
  assert.match(workflow, /Generate synthetic test fixtures and guaranteed cleanup SQL/);
  assert.match(workflow, /Always remove synthetic Preview fixtures and verify cleanup/);
  assert.match(workflow, /all synthetic Preview test rows and sessions removed/);
});


test("Preview directory acceptance exercises the deployed Worker and deterministic synthetic ordering", () => {
  assert.match(workflow, /https:\/\/prochelia-api-preview\.rzem92\.workers\.dev/);
  assert.match(workflow, /created_at,updated_at/);
  assert.match(workflow, /9999-12-31 23:59:59/);
  assert.match(workflow, /offset=not-a-number/);
  assert.match(workflow, /printf 'E2E_CLIENT_OFFSET=0\\nE2E_INTERVENANT_OFFSET=0\\n' >> "\$GITHUB_ENV"/);
  assert.doesNotMatch(workflow, /E2E_CLIENT_OFFSET=0\\\\nE2E_INTERVENANT_OFFSET=0/);
  assert.match(workflow, /grep -Fx 'E2E_CLIENT_OFFSET=0'/);
  assert.match(workflow, /grep -Fx 'E2E_INTERVENANT_OFFSET=0'/);
  assert.doesNotMatch(workflow, /offset=50001/);
});


test("Preview E2E asserts the nested pagination object returned by the directory API", () => {
  assert.match(workflow, /firstBody\.pagination\?\.has_more !== true/);
  assert.match(workflow, /firstBody\.pagination\?\.next_offset !== clientOffset \+ 100/);
  assert.match(workflow, /secondBody\.pagination\?\.has_more !== false/);
  assert.match(workflow, /providerBody\.pagination\?\.has_more !== false/);
  assert.doesNotMatch(workflow, /firstBody\.has_more|secondBody\.has_more|providerBody\.has_more/);
});

test("Preview acceptance exercises the Pages BFF and the Worker with the same synthetic session fixtures", () => {
  assert.match(workflow, /expectStatusAt\(pages, '\/api\/clients'/);
  assert.match(workflow, /expectStatusAt\(pages, '\/api\/intervenants'/);
  assert.match(workflow, /PAGES_PREVIEW_URL/);
  assert.match(workflow, /Pages BFF and Preview Worker/);
});

test("Preview E2E resource-link rows supply all six declared columns", () => {
  assert.ok(workflow.includes("INSERT INTO organization_resource_links (id,organization_id,resource_type,resource_id,status,linked_by_user_id) VALUES"));
  assert.ok(workflow.includes("'active',managerId"));
  assert.ok(workflow.includes("[prefix+'provider-link',organizationId,'intervenant',prefix+'intervenant','active',managerId]"));
});

test("Preview directory fixtures carry tenant ownership and guaranteed relation cleanup", () => {
  assert.match(workflow, /INSERT INTO organizations/);
  assert.match(workflow, /INSERT INTO organization_memberships/);
  assert.match(workflow, /INSERT INTO organization_memberships \(id,organization_id,user_id,role,status,invited_by_user_id,activated_at\)/);
  assert.match(workflow, /INSERT INTO clients \(id,user_id,tenant_id,/);
  assert.match(workflow, /INSERT INTO intervenants \(id,user_id,tenant_id,/);
  assert.match(workflow, /INSERT INTO organization_resource_links/);
  assert.match(workflow, /DELETE FROM organization_resource_links/);
  assert.match(workflow, /DELETE FROM organization_memberships/);
  assert.match(workflow, /DELETE FROM organizations/);
});
