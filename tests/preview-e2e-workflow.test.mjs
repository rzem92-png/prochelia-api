import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/preview-directory-e2e-acceptance.yml", import.meta.url), "utf8");

test("Preview E2E is available only as a reusable final stage of the single Preview workflow", () => {
  assert.match(workflow, /workflow_call:/);
  assert.match(workflow, /run_preview_e2e:/);
  assert.doesNotMatch(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /workflow_run:/);
  assert.ok(workflow.includes("inputs.run_preview_e2e == true"));
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(workflow.includes("github.ref == 'refs/heads/fix/belybuz-invitation-guard-incremental-0035-20261228'"));
  assert.ok(workflow.includes("ref: ${{ github.sha }}"));
});

test("Preview E2E pins the isolated D1 and discovers the current Pages deployment dynamically", () => {
  assert.match(workflow, /PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.doesNotMatch(workflow, /PAGES_PREVIEW_COMMIT: [a-f0-9]{40}/);
  assert.ok(workflow.includes("deployments?env=preview&page=$page&per_page=25"));
  assert.ok(workflow.includes('while [[ "$page" -le 200 ]]'));
  assert.ok(workflow.includes('[[ "$page_count" -eq 25 ]]'));
  assert.ok(workflow.includes("fix/home-services-workbench-pagination-20261225"));
  assert.ok(workflow.includes('latest_stage.status == "success"'));
  assert.ok(workflow.includes("services.NEXUS_SUPRA.service == $nexus"));
  assert.ok(workflow.includes("sort_by(.created_on)"));
  assert.ok(workflow.includes(".result.services.PROCHELIA_API.service == $worker"));
  assert.ok(workflow.includes("PAGES_PREVIEW_URL=%s"));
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
  assert.match(workflow, /client-onboarding\/edge-status/);
  assert.match(workflow, /onboardingEdgeBody\.enabled !== false/);
  assert.match(workflow, /disabledOnboarding\.response\.status !== 503/);
  assert.match(workflow, /blockedInviteAccept\.response\.status !== 503/);
  assert.match(workflow, /API_ROUTE_NOT_ENABLED/);
});


test("Preview directory E2E seeds a dedicated organization and active manager membership", () => {
  assert.match(workflow, /INSERT INTO organizations/);
  assert.match(workflow, /INSERT INTO organization_memberships/);
  assert.match(workflow, /q\('OWNER'\)/);
  assert.match(workflow, /INSERT INTO organization_resource_links/);
  assert.match(workflow, /tenant_id/);
  assert.match(workflow, /E2E_CLIENT_OFFSET=0/);
  assert.match(workflow, /scope\?\.tenant_scoped !== true/);
});

test("Synthetic organization links are removed before parent rows during guaranteed cleanup", () => {
  const cleanup = workflow.slice(workflow.indexOf("const cleanup = ["), workflow.indexOf("].join", workflow.indexOf("const cleanup = [")));
  assert.ok(cleanup.indexOf("organization_resource_links") < cleanup.indexOf("organizations"));
  assert.ok(cleanup.indexOf("organization_memberships") < cleanup.indexOf("organizations"));
  assert.ok(cleanup.indexOf("clients") < cleanup.indexOf("organizations"));
  assert.ok(cleanup.indexOf("intervenants") < cleanup.indexOf("organizations"));
});


test("Preview directory E2E seeds a poisoned cross-tenant resource link and rejects leakage", () => {
  assert.match(workflow, /foreignOrganizationId/);
  assert.match(workflow, /foreignClientUserId/);
  assert.match(workflow, /foreignClientLink/);
  assert.match(workflow, /foreign-client/);
  assert.match(workflow, /row\.id === prefix \+ 'foreign-client'/);
});

 
test("Preview directory E2E authenticates two tenants and proves isolation through Worker and Pages BFF", () => {
  for (const marker of [
    "foreignManagerToken",
    "foreignManagerId",
    "foreign-manager-membership",
    "foreignClientValidLink",
    "E2E_FOREIGN_MANAGER_TOKEN",
    "Second tenant did not receive only its own linked client",
    "Second tenant received a provider belonging to the first tenant",
    "Pages BFF leaked or omitted the second tenant client",
    "organization_id=' + encodeURIComponent(prefix + 'foreign-organization')"
  ]) {
    assert.ok(workflow.includes(marker), "missing two-tenant E2E contract: " + marker);
  }
  assert.match(workflow, /expectStatusAt\(pages, '\/api\/clients\?offset=0', foreignManager, 200\)/);
  assert.match(workflow, /expectStatusAt\(pages, '\/api\/clients\?organization_id='/);
});

test("Each synthetic tenant organization is created by its own tenant manager",()=>{
  assert.ok(workflow.includes("q(organizationId),q('BELYBUZ E2E Synthetic'),q('BELYBUZ E2E Synthetic'),q('FR'),q('active'),q(managerId)"));
  assert.ok(workflow.includes("q(foreignOrganizationId),q('BELYBUZ E2E Foreign Synthetic'),q('BELYBUZ E2E Foreign Synthetic'),q('FR'),q('active'),q(foreignManagerId)"));
});

test("Preview E2E never reads global directory counts to calculate tenant-scoped offsets", () => {
  assert.match(workflow, /E2E_CLIENT_OFFSET=0/);
  assert.match(workflow, /E2E_INTERVENANT_OFFSET=0/);
  assert.doesNotMatch(workflow, /SELECT \\(SELECT COUNT\\(\\*\\) FROM clients\\)/);
  assert.doesNotMatch(workflow, /SELECT \\(SELECT COUNT\\(\\*\\) FROM intervenants\\)/);
  assert.match(workflow, /INSERT INTO organizations/);
  assert.match(workflow, /INSERT INTO organization_resource_links/);
  assert.match(workflow, /foreignManagerToken/);
});
