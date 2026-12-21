import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const workflow = await readFile(new URL("../.github/workflows/deploy-preview-worker-manual.yml", import.meta.url), "utf8");
const generator = await readFile(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url), "utf8");
const belybuzWorkflow = await readFile(new URL("../.github/workflows/belybuz-preview-tenant-rollout.yml", import.meta.url), "utf8");
const bffAccountsWorkflow = await readFile(new URL("../.github/workflows/preview-bff-accounts-e2e.yml", import.meta.url), "utf8");
const v7SecurityWorkflow = await readFile(new URL("../.github/workflows/v7-security-tests.yml", import.meta.url), "utf8");
const apiSource = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("Preview deploy is manual and requires exact confirmation on main", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /DEPLOY_PREVIEW_ONLY/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
});

test("Preview deploy pins isolated Worker and Preview D1, never production", () => {
  assert.match(generator, /name:\s*"prochelia-api-preview"/);
  assert.match(generator, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(generator, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(generator, /preview\.name === production\.name/);
  assert.match(generator, /APP_ENV:\s*"preview"/);
  assert.doesNotMatch(workflow, /keep_vars|--keep-vars/);
  assert.match(generator, /r2_buckets:\s*\[\{/);
  assert.match(generator, /binding:\s*"BACKUP_BUCKET"/);
  assert.match(generator, /https:\/\/83a36d32\.prochelia\.pages\.dev/);
  assert.match(generator, /bucket_name:\s*"belybuz-preview-worker-backups-eu"/);
  assert.match(generator, /jurisdiction:\s*"eu"/);
  assert.match(workflow, /Verify dedicated Preview R2 bucket has EU jurisdiction/);
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /jurisdiction == "eu"/);
});

test("Preview deploy runs the complete security suite and dry-run before the only deployment command", () => {
  const tests = workflow.indexOf("Run backend contract and complete security regression suite");
  const dryRun = workflow.indexOf("Validate Wrangler bundle without deployment");
  const deploy = workflow.indexOf("Deploy ONLY the isolated Preview Worker");
  assert.ok(tests >= 0 && dryRun > tests && deploy > dryRun);
  assert.match(workflow, /tests\/directory-api\.test\.js/);
  assert.match(workflow, /tests\/bootstrap-atomic\.test\.js/);
  assert.match(workflow, /--dry-run/);
  assert.match(workflow, /wrangler@4 deploy --config wrangler\.preview\.generated\.json/);
  assert.match(workflow, /node scripts\/generate-preview-wrangler-config\.mjs/);
  assert.doesNotMatch(workflow, /d1 migrations apply/);
});

test("checkout and Node setup actions are pinned to immutable SHAs", () => {
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
});

test("Preview deployment config generator emits only isolated EU Preview bindings", async () => {
  const directory = await mkdtemp(join(tmpdir(), "prochelia-preview-config-"));
  try {
    await writeFile(join(directory, "wrangler.jsonc"), JSON.stringify({
      name: "prochelia-api",
      d1_databases: [{ binding: "DB", database_id: "04f52830-ef5a-4f17-a640-42bbc2381bba" }]
    }));
    const script = fileURLToPath(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = JSON.parse(await readFile(join(directory, "wrangler.preview.generated.json"), "utf8"));
    assert.equal(generated.name, "prochelia-api-preview");
    assert.equal(generated.vars.APP_ENV, "preview");
    assert.equal(generated.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
    assert.equal(generated.r2_buckets[0].jurisdiction, "eu");
    assert.notEqual(generated.d1_databases[0].database_id, "04f52830-ef5a-4f17-a640-42bbc2381bba");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("Worker build validation never bundles against the production D1 configuration", async () => {
  const validation = await readFile(new URL("../.github/workflows/worker-build-validation.yml", import.meta.url), "utf8");
  assert.match(validation, /Assert generated config is isolated to Preview/);
  assert.match(validation, /wrangler\.preview\.generated\.json/);
  assert.doesNotMatch(validation, /deploy --dry-run --config wrangler\.jsonc/);
  assert.match(validation, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(validation, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
});

test("BELYBUZ Preview bootstrap waits for Worker/D1 readiness and retries only secret propagation", () => {
  assert.ok(belybuzWorkflow.includes("api/health"));
  assert.ok(belybuzWorkflow.includes("api/auth/status"));
  assert.ok(belybuzWorkflow.includes("for attempt in {1..10}"));
  assert.ok(belybuzWorkflow.includes("BOOTSTRAP_NOT_CONFIGURED"));
  assert.ok(belybuzWorkflow.includes("manager_ready=true"));
  assert.ok(belybuzWorkflow.includes("secret delete BOOTSTRAP_TOKEN"));
});

test("demo tenant provisioning passes the global tenant guard only on its authenticated POST routes", () => {
  assert.match(apiSource, /tenantBusinessExact = new Set\([\s\S]*?'\/api\/demo\/clients',[\s\S]*?'\/api\/demo\/intervenants'/);
  assert.match(apiSource, /tenantDemoProvisionPath =\s*preflightPath === '\/api\/demo\/clients'[\s\S]*?preflightPath === '\/api\/demo\/intervenants'[\s\S]*?tenantDemoProvisionPath && preflightMethod !== 'POST'[\s\S]*?return json\([\s\S]*?METHOD_NOT_ALLOWED[\s\S]*?\},405,[\s\S]*?const tenantScopedDemoProvision =\s*preflightMethod === 'POST' && tenantDemoProvisionPath[\s\S]*?const requiresTenantContext =/);
  assert.match(apiSource, /!tenantScopedDemoProvision/);
  assert.match(apiSource, /requiresTenantContext &&\s*!tenantScopedDemoProvision/);
  assert.match(belybuzWorkflow, /organization-directory\.json/);
  assert.match(belybuzWorkflow, /belybuz-demo-org-primary-v1/);
  assert.match(belybuzWorkflow, /belybuz-demo-org-secondary-v1/);
  assert.doesNotMatch(belybuzWorkflow, /belybuz-demo-org-\$GITHUB_RUN_ID/);
});

test("Preview bootstrap can rotate only the reserved fictitious manager and prints safe provider failure reason", () => {
  assert.ok(apiSource.includes("BOOTSTRAP_DEMO_RESET_NOT_ALLOWED"));
  assert.ok(apiSource.includes('email === "gerante.belybuz@example.invalid"'));
  assert.ok(apiSource.includes('env.APP_ENV === "preview"'));
  assert.ok(apiSource.includes("Number(total?.total || 0) !== 1"));
  assert.ok(belybuzWorkflow.includes(".created == true or .reset == true"));
  assert.ok(belybuzWorkflow.includes("Preview intervenant provisioning failed"));
  assert.ok(belybuzWorkflow.includes("provider_create_status"));
});


test("authenticated Pages BFF E2E selects the newest unexpired credential artifact from the same branch", () => {
  assert.match(bffAccountsWorkflow, /actions\/artifacts\?name=belybuz-preview-demo-credentials&per_page=100/);
  assert.match(bffAccountsWorkflow, /workflow_run\.head_branch == \$branch/);
  assert.match(bffAccountsWorkflow, /\.expired == false/);
  assert.match(bffAccountsWorkflow, /expires_at/);
  assert.match(bffAccountsWorkflow, /fromdateiso8601/);
  assert.doesNotMatch(bffAccountsWorkflow, /API_ARTIFACT_ID:\s*["']\d+/);
  assert.doesNotMatch(bffAccountsWorkflow, /actions\/artifacts\/16707004275/);
});


test("tenant rollout requires an existing EU bucket and enabled Object Lock before export or migration", () => {
  const lockGate = belybuzWorkflow.indexOf("Object Lock must cover the complete backup namespace");
  const exportStep = belybuzWorkflow.indexOf("Export Preview D1 and verify local restore");
  const uploadStep = belybuzWorkflow.indexOf("Encrypt and upload pre-migration backup to EU R2");
  const migrationStep = belybuzWorkflow.indexOf("Apply only the two pending tenant migrations to Preview D1");
  assert.ok(lockGate >= 0 && exportStep > lockGate && uploadStep > exportStep && migrationStep > uploadStep);
  assert.ok(belybuzWorkflow.includes('changed="$(printf'));
  assert.ok(belybuzWorkflow.includes('expected="$(printf'));
  assert.ok(belybuzWorkflow.includes("| sort)"));
  assert.match(belybuzWorkflow, /\/r2\/buckets\/\$R2_BUCKET\/lock/);
  assert.match(belybuzWorkflow, /\.result\.rules\[\]\?/);
  assert.match(belybuzWorkflow, /\$p == "" or \("preview-d1\/" \| startswith\(\$p\)\)/);
  assert.match(belybuzWorkflow, /No enabled R2 Object Lock rule covers the complete preview-d1\//);
  assert.match(belybuzWorkflow, /Pre-provisioned EU R2 bucket/);
  const bucketPreflight = belybuzWorkflow.slice(belybuzWorkflow.indexOf("ensure_eu_bucket()"), lockGate);
  assert.doesNotMatch(bucketPreflight, /-X POST/);
});


test("V7 Preview E2E resolves only an unexpired credential artifact from the exact PR head branch", () => {
  assert.match(v7SecurityWorkflow, /PR_HEAD_BRANCH:\s*\$\{\{ github\.event\.pull_request\.head\.ref \}\}/);
  assert.match(v7SecurityWorkflow, /actions\/artifacts\?name=belybuz-preview-demo-credentials&per_page=100/);
  assert.match(v7SecurityWorkflow, /workflow_run\.head_branch == \$branch/);
  assert.match(v7SecurityWorkflow, /\.expired == false/);
  assert.match(v7SecurityWorkflow, /expires_at/);
  assert.match(v7SecurityWorkflow, /fromdateiso8601/);
  assert.doesNotMatch(v7SecurityWorkflow, /API_ARTIFACT_ID/);
  assert.match(v7SecurityWorkflow, /id: credentials/);
  assert.match(v7SecurityWorkflow, /available=false/);
  assert.match(v7SecurityWorkflow, /available=true/);
  assert.match(v7SecurityWorkflow, /if: steps\.credentials\.outputs\.available == 'true'/);
  assert.match(v7SecurityWorkflow, /if: steps\.credentials\.outputs\.available != 'true'/);
  assert.match(v7SecurityWorkflow, /This is a skipped acceptance test, not a passing E2E result/);
  assert.doesNotMatch(v7SecurityWorkflow, /actions\/artifacts\/16707004275/);
});
