import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/preview-directory-e2e-acceptance.yml", import.meta.url), "utf8");

test("Preview E2E requires an explicit Pages deployment and exact frontend commit", () => {
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("RUN_PREVIEW_DIRECTORY_E2E"));
  assert.ok(workflow.includes("pages_deployment_id:"));
  assert.ok(workflow.includes("pages_commit_sha:"));
  assert.ok(workflow.includes("api_worker_service:"));
  assert.ok(workflow.includes("inputs.pages_deployment_id"));
  assert.ok(workflow.includes("inputs.pages_commit_sha"));
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(!workflow.includes("workflow_run:"));
});

test("Preview E2E pins the isolated D1 and Worker but never a stale Pages deployment", () => {
  assert.ok(workflow.includes("PREVIEW_DB_ID: e3cf167c-37e1-4d72-9ac6-b3e27c14b97f"));
  assert.ok(workflow.includes("Candidate API Worker settings access"));
  assert.ok(workflow.includes("/workers/scripts/$PAGES_EXPECTED_API_SERVICE/settings"));
  assert.ok(workflow.includes("Exact Pages API Worker D1 binding verified."));
  assert.ok(workflow.includes("No synthetic fixtures will be seeded."));
  assert.ok(!workflow.includes(".result.d1_databases.DB.id"));
  assert.ok(workflow.includes("PAGES_PREVIEW_URL"));
  assert.ok(workflow.includes("const base = process.env.PAGES_PREVIEW_URL"));
  assert.ok(!workflow.includes("const base = 'https://prochelia-api-preview.rzem92.workers.dev'"));
  assert.ok(workflow.includes("PAGES_EXPECTED_COMMIT: ${{ inputs.pages_commit_sha }}"));
  assert.ok(workflow.includes("PAGES_EXPECTED_API_SERVICE: ${{ inputs.api_worker_service }}"));
  assert.ok(workflow.includes('--arg worker "$PAGES_EXPECTED_API_SERVICE"'));
  assert.ok(!workflow.includes('--arg worker "prochelia-api-preview"'));
  assert.ok(workflow.includes("PAGES_DEPLOYMENT_ID: ${{ inputs.pages_deployment_id }}"));
  assert.ok(!workflow.includes("83a36d32-4880-4417-a684-f9247e42debf"));
  assert.ok(!workflow.includes("PREVIEW_DB_ID: 04f52830-ef5a-4f17-a640-42bbc2381bba"));
});

test("Pages binding mismatch diagnostics expose only non-secret deployment metadata", () => {
  const marker = "Safe metadata diagnostic follows.";
  const start = workflow.indexOf(marker);
  assert.notEqual(start, -1, "safe mismatch diagnostic must exist");
  const block = workflow.slice(start, workflow.indexOf("exit 1", start));
  for (const field of ["environment", "uses_functions", "api_service", "worker_service", "commit_hash"]) {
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
  assert.match(workflow, /DELETE FROM organization_memberships/);
  assert.match(workflow, /DELETE FROM organizations/);
  assert.match(workflow, /results\[0\]\.memberships == 0/);
  assert.match(workflow, /results\[0\]\.organizations == 0/);
});


test("Preview directory acceptance exercises Pages BFF to the Preview Worker and deterministic synthetic ordering", () => {
  assert.ok(workflow.includes('--arg worker "$PAGES_EXPECTED_API_SERVICE"'));
  assert.match(workflow, /const base = process\.env\.PAGES_PREVIEW_URL/);
  assert.match(workflow, /created_at,updated_at/);
  assert.match(workflow, /9999-12-31 23:59:59/);
  assert.match(workflow, /offset=not-a-number/);
  assert.doesNotMatch(workflow, /offset=50001/);
  assert.doesNotMatch(workflow, /https:\/\/prochelia-api-preview\.rzem92\.workers\.dev/);
});

test("Preview E2E fixtures create an explicit tenant and active owner membership", () => {
  assert.match(workflow, /INSERT INTO organizations \(id,legal_name,display_name/);
  assert.match(workflow, /INSERT INTO organization_memberships \(id,organization_id,user_id,role,status/);
  assert.match(workflow, /'OWNER','active'/);
  assert.match(workflow, /tenant_id\) VALUES/);
  assert.match(workflow, /E2E_ORG_ID=/);
  assert.match(workflow, /E2E_CLIENT_OFFSET=0/);
  assert.match(workflow, /E2E_INTERVENANT_OFFSET=0/);
  assert.match(workflow, /\/api\/organizations/);
  assert.match(workflow, /Authenticated organization picker did not return the synthetic active membership/);
  assert.match(workflow, /organization_id=/);
});

test("Preview E2E includes a second-tenant decoy to prove directory isolation", () => {
  assert.match(workflow, /other-organization/);
  assert.match(workflow, /other-tenant-client/);
  assert.match(workflow, /Synthetic cross-tenant decoy/);
  assert.match(workflow, /tenant_id\) VALUES/);
  assert.match(workflow, /items\.every\(row => row\.id\.startsWith\(prefix \+ 'client-'\)\)/);
  assert.match(workflow, /secondBody\.items\.length !== 1/);
});
