import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const workflow = await readFile(new URL("../.github/workflows/deploy-preview-worker-manual.yml", import.meta.url), "utf8");
const nexusWorkflow = await readFile(new URL("../.github/workflows/deploy-nexus-supra-preview.yml", import.meta.url), "utf8");
const generator = await readFile(new URL("../scripts/generate-preview-wrangler-config.mjs", import.meta.url), "utf8");
const nexusConfig = await readFile(new URL("../wrangler.nexus-preview.jsonc", import.meta.url), "utf8");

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
  assert.match(generator, /bucket_name:\s*"belybuz-preview-backups-eu"/);
  assert.match(generator, /jurisdiction:\s*"eu"/);
  assert.match(workflow, /Verify canonical Preview R2 bucket has EU jurisdiction/);
  assert.match(workflow, /Verify canonical Preview R2 bucket remains private/);
  assert.ok(workflow.includes("/domains/managed"));
  assert.ok(workflow.includes(".result.enabled == false"));
  assert.ok(workflow.includes("/domains/custom"));
  assert.ok(workflow.includes("((.result.domains // []) | length == 0)"));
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
  assert.match(workflow, /tests\/cyber-shield\.test\.mjs/);
  assert.match(workflow, /tests\/cyber-shield-routing\.test\.mjs/);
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
    assert.equal(generated.r2_buckets[0].bucket_name, "belybuz-preview-backups-eu");
    assert.notEqual(generated.d1_databases[0].database_id, "04f52830-ef5a-4f17-a640-42bbc2381bba");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("NEXUS Preview deploy requires manual confirmation on main and a dedicated deploy token", () => {
  assert.match(nexusWorkflow, /workflow_dispatch:/);
  assert.match(nexusWorkflow, /DEPLOY_NEXUS_SUPRA_PREVIEW_ONLY/);
  assert.match(nexusWorkflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(nexusWorkflow, /environment: nexus-supra-preview/);
  assert.match(nexusWorkflow, /secrets\.NEXUS_CLOUDFLARE_PREVIEW_DEPLOY_TOKEN/);
  assert.match(nexusWorkflow, /CLOUDFLARE_ACCOUNT_ID: f2a79e9fa41566a8ec80fb24c02c60eb/);
  assert.match(nexusWorkflow, /secrets\.NEXUS_CLOUDFLARE_READ_TOKEN/);
  assert.match(nexusWorkflow, /restore_run_id:/);
  assert.match(nexusWorkflow, /actions: read/);
  assert.match(nexusWorkflow, /RESTORE_RUN_ID/);
  assert.match(nexusWorkflow, /restore-preview-r2-backup-isolated-test\.yml/);
  assert.match(nexusWorkflow, /EXPECTED_MAIN_SHA: \$\{\{ github\.sha \}\}/);
  assert.match(nexusWorkflow, /\.head_sha == \$expected_sha/);
  assert.match(nexusWorkflow, /exact same commit as this deployment/);
  assert.match(nexusWorkflow, /\.status == "completed"/);
  assert.match(nexusWorkflow, /\.conclusion == "success"/);
  assert.match(nexusWorkflow, /test "\$age_seconds" -ge 0 && test "\$age_seconds" -le 604800/);
  const bucketGate = nexusWorkflow.indexOf("Require the exact R2 backup bucket");
  const restoreGate = nexusWorkflow.indexOf("Require recent successful isolated Preview R2 restore evidence");
  const deployStep = nexusWorkflow.indexOf("Deploy ONLY the isolated NEXUS Preview Worker");
  assert.ok(bucketGate >= 0 && restoreGate > bucketGate && deployStep > restoreGate);
  assert.doesNotMatch(nexusWorkflow, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.doesNotMatch(nexusWorkflow, /secrets\.CLOUDFLARE_ACCOUNT_ID/);
});

test("NEXUS deployment refuses missing scoped credentials and never runs D1 SQL migrations", () => {
  const deploy = nexusWorkflow.indexOf("Deploy ONLY the isolated NEXUS Preview Worker");
  assert.ok(deploy >= 0);
  assert.match(nexusWorkflow, /Missing NEXUS_CLOUDFLARE_PREVIEW_DEPLOY_TOKEN; refusing deployment/);
  assert.match(nexusWorkflow, /wrangler@4 deploy --config wrangler\.nexus-preview\.jsonc/);
  assert.doesNotMatch(nexusWorkflow, /d1 migrations apply/);
  assert.match(nexusWorkflow, /APP_ENV.*preview/);
  assert.match(nexusWorkflow, /belybuz-nexus-supra-lab-eu/);
  assert.match(nexusWorkflow, /55057609-8c35-4d11-a350-49faf24266a0/);
  assert.match(nexusWorkflow, /e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
});


test("NEXUS Preview allowlists the verified stable Pages branch alias", () => {
  const origin = "https://belybuz-nexus-durable-queue.prochelia.pages.dev";
  assert.ok(nexusConfig.includes(origin));
  assert.ok(nexusWorkflow.includes(origin));
  assert.ok(!nexusConfig.includes("https://belybuz-nexus-ui-specialist.prochelia.pages.dev"));
  assert.ok(nexusConfig.includes("55057609-8c35-4d11-a350-49faf24266a0"));
  assert.ok(nexusConfig.includes("belybuz-nexus-supra-lab-eu"));
  assert.ok(nexusConfig.includes("\"binding\": \"LAB_BUCKET\""));
});
