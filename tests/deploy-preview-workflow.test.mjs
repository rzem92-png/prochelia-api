import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const workflow = await readFile(new URL("../.github/workflows/deploy-preview-worker-manual.yml", import.meta.url), "utf8");
const generator = await readFile(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url), "utf8");
const supportWorkflow = await readFile(new URL("../.github/workflows/deploy-belybuz-support-preview.yml", import.meta.url), "utf8");
const supportConfig = await readFile(new URL("../scripts/enable-support-preview-config.mjs", import.meta.url), "utf8");
const runtimeSmoke = await readFile(new URL("../.github/workflows/smoke-belybuz-preview.yml", import.meta.url), "utf8");

test("Preview deploy is manual and allows only main or explicitly allowlisted Preview candidate branches with exact confirmation", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /DEPLOY_PREVIEW_ONLY/);
  assert.doesNotMatch(workflow, /enable_client_onboarding:/);
  assert.doesNotMatch(workflow, /inputs\.enable_client_onboarding/);
  assert.match(workflow, /BELYBUZ_PREVIEW_ONBOARDING_ENABLED: "false"/);
  assert.doesNotMatch(workflow, /Verify Preview invitation migration before enabling onboarding/);
  assert.match(workflow, /fix\/belybuz-invitation-guard-incremental-0035-20261228/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/belybuz\/e2e-pin-latest-pages-preview-20261226'/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/belybuz\/customer-invitation-onboarding-preview-20261228'/);
});

test("Preview deploy pins isolated Worker and Preview D1, never production", () => {
  assert.match(generator, /name:\s*"prochelia-api-preview"/);
  assert.match(generator, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(generator, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(generator, /preview\.name === production\.name/);
  assert.match(generator, /APP_ENV:\s*"preview"/);
  assert.match(generator, /BELYBUZ_HOME_SERVICES_ENABLED:\s*"false"/);
  assert.match(generator, /BELYBUZ_CLIENT_ONBOARDING_ENABLED:\s*onboardingEnabled \? "true" : "false"/);
  assert.match(generator, /BELYBUZ_CLIENT_ONBOARDING_ENV:\s*"preview"/);
  assert.match(generator, /binding:\s*"HOME_SERVICE_EVIDENCE"/);
  assert.match(generator, /belybuz-home-services-evidence-preview-eu/);
  assert.doesNotMatch(workflow, /keep_vars|--keep-vars/);
  assert.match(generator, /r2_buckets:\s*\[\{/);
  assert.match(generator, /binding:\s*"BACKUP_BUCKET"/);
  assert.match(generator, /https:\/\/83a36d32\.prochelia\.pages\.dev/);
  assert.match(generator, /https:\/\/belybuz-frontend-reconcile-m\.prochelia\.pages\.dev/);
  assert.match(generator, /https:\/\/68564329\.prochelia\.pages\.dev/);
  assert.match(generator, /const expectedPreviewBackupBucket = "prochelia-preview-backups-eu-locked"/);
  assert.doesNotMatch(generator, /prochelia-preview-backups-eu-v2/);
  assert.match(generator, /jurisdiction:\s*"eu"/);
  assert.match(workflow, /Verify dedicated Preview R2 bucket has EU jurisdiction/);
  assert.match(workflow, /prochelia-preview-backups-eu-locked/);
  assert.doesNotMatch(workflow, /prochelia-preview-backups-eu-v2/);
  assert.match(workflow, /r2\/buckets\/prochelia-preview-backups-eu-locked\/lock/);
  assert.match(workflow, /preview-d1\//);
  assert.match(workflow, /maxAgeSeconds >= 7776000/);
  assert.match(workflow, /No active 90-day Object Lock rule covers preview-d1/);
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
  assert.match(workflow, /tests\/test_migrations_sqlite\.py/);
  assert.match(workflow, /tests\/test_preview_canonical_migrations\.py/);
  assert.match(workflow, /tests\/test_home_services_transition_guards\.py/);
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
    assert.equal(generated.vars.BELYBUZ_HOME_SERVICES_ENABLED, "false");
    assert.equal(generated.vars.BELYBUZ_CLIENT_ONBOARDING_ENABLED, "false");
    const enabledResult = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8", env: { ...process.env, BELYBUZ_PREVIEW_ONBOARDING_ENABLED: "true" } });
    assert.equal(enabledResult.status, 0, enabledResult.stderr || enabledResult.stdout);
    const enabledGenerated = JSON.parse(await readFile(join(directory, "wrangler.preview.generated.json"), "utf8"));
    assert.equal(enabledGenerated.vars.BELYBUZ_CLIENT_ONBOARDING_ENABLED, "true");
    assert.equal(enabledGenerated.vars.BELYBUZ_CLIENT_ONBOARDING_ENV, "preview");
    const resetResult = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8", env: { ...process.env, BELYBUZ_PREVIEW_ONBOARDING_ENABLED: "false" } });
    assert.equal(resetResult.status, 0, resetResult.stderr || resetResult.stdout);

    assert.equal(generated.vars.BELYBUZ_CLIENT_ONBOARDING_ENV, "preview");
    assert.equal(generated.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
    assert.equal(generated.r2_buckets[0].bucket_name, "prochelia-preview-backups-eu-locked");
    assert.equal(generated.r2_buckets[0].jurisdiction, "eu");
    assert.equal(generated.r2_buckets[1].binding, "HOME_SERVICE_EVIDENCE");
    assert.equal(generated.r2_buckets[1].bucket_name, "belybuz-home-services-evidence-preview-eu");
    assert.equal(generated.r2_buckets[1].jurisdiction, "eu");
    assert.notEqual(generated.d1_databases[0].database_id, "04f52830-ef5a-4f17-a640-42bbc2381bba");
    const enableScript = fileURLToPath(new URL("../scripts/enable-support-preview-config.mjs", import.meta.url));
    const enableResult = spawnSync(process.execPath, [enableScript], { cwd: directory, encoding: "utf8" });
    assert.equal(enableResult.status, 0, enableResult.stderr || enableResult.stdout);
    const enabled = JSON.parse(await readFile(join(directory, "wrangler.preview.generated.json"), "utf8"));
    assert.equal(enabled.vars.SUPPORT_WORKSPACE_ENABLED, "true");
    assert.equal(enabled.vars.BELYBUZ_HOME_SERVICES_ENABLED, "false");
    assert.equal(enabled.vars.BELYBUZ_CLIENT_ONBOARDING_ENABLED, "false");
    assert.equal(enabled.vars.BELYBUZ_CLIENT_ONBOARDING_ENV, "preview");
    assert.equal(enabled.r2_buckets.length, 2);
    assert.ok(enabled.r2_buckets.some(bucket => bucket.binding === "HOME_SERVICE_EVIDENCE" && bucket.bucket_name === "belybuz-home-services-evidence-preview-eu" && bucket.jurisdiction === "eu"));
    enabled.d1_databases[0].database_id = "04f52830-ef5a-4f17-a640-42bbc2381bba";
    await writeFile(join(directory, "wrangler.preview.generated.json"), JSON.stringify(enabled));
    const rejected = spawnSync(process.execPath, [enableScript], { cwd: directory, encoding: "utf8" });
    assert.notEqual(rejected.status, 0, "support flag must refuse the Production D1 identity");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("BELYBUZ support Preview deployment is pinned to one feature branch and exact confirmation", () => {
  assert.match(supportWorkflow, /workflow_dispatch:/);
  assert.match(supportWorkflow, /push:\s*branches:\s*\[main\]/);
  assert.match(supportWorkflow, /github\.event_name == 'push'/);
  assert.match(supportWorkflow, /BELYBUZ_SUPPORT_PREVIEW_ONLY:/);
  assert.match(supportWorkflow, /github\.event\.head_commit\.message/);
  assert.match(supportWorkflow, /refs\/heads\/fix\/support-tenant-isolation-20261223/);
  assert.match(supportWorkflow, /DEPLOY_BELYBUZ_SUPPORT_PREVIEW_ONLY/);
  assert.match(supportWorkflow, /prochelia-api-preview/);
  assert.match(supportWorkflow, /wrangler@4 deploy --config wrangler\.preview\.generated\.json/);
  assert.match(supportWorkflow, /--dry-run/);
  assert.doesNotMatch(supportWorkflow, /d1 migrations apply|wrangler deploy --env production/i);
  assert.match(supportConfig, /SUPPORT_WORKSPACE_ENABLED = "true"/);
  assert.match(supportConfig, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(supportConfig, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.match(supportConfig, /prochelia-preview-backups-eu-locked/);
  assert.match(supportConfig, /belybuz-home-services-evidence-preview-eu/);
  assert.match(supportConfig, /BELYBUZ_HOME_SERVICES_ENABLED !== "false"/);
  assert.match(supportConfig, /jurisdiction !== "eu"/);
});


test("BELYBUZ Preview runtime smoke checks health, authentication gates and Pages Preview", () => {
  assert.match(runtimeSmoke, /prochelia-api-preview\.rzem92\.workers\.dev\/api\/v7\/status/);
  assert.match(runtimeSmoke, /api\/organizations\/mine/);
  assert.match(runtimeSmoke, /api\/support\/cases/);
  assert.match(runtimeSmoke, /api\/support\/dashboard/);
  assert.match(runtimeSmoke, /belybuz-preview\.prochelia\.pages\.dev/);
  assert.match(runtimeSmoke, /test "\$status" = "401"/);
  assert.match(runtimeSmoke, /test "\$status" = "200"/);
  assert.match(runtimeSmoke, /BELYBUZ_SUPPORT_PREVIEW_SMOKE:/);
  assert.doesNotMatch(runtimeSmoke, /(?:^|\s)-X\s*(?:POST|PUT|DELETE)\b|d1 migrations apply/i);
});


test("One manual Preview dispatch runs the Pages-to-Worker E2E as a dependent reusable job", () => {
  assert.match(workflow, /preview-directory-e2e:/);
  assert.match(workflow, /needs: preview-only/);
  assert.match(workflow, /uses: \.\/\.github\/workflows\/preview-directory-e2e-acceptance\.yml/);
  assert.match(workflow, /run_preview_e2e: true/);
  assert.match(workflow, /secrets: inherit/);
});
