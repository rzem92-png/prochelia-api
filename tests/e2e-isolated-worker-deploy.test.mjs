import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const config = JSON.parse(await readFile(new URL("../wrangler.belybuz-e2e-isolated-worker.jsonc", import.meta.url), "utf8"));
const workflow = await readFile(new URL("../.github/workflows/belybuz-e2e-isolated-worker-deploy.yml", import.meta.url), "utf8");

test("E2E Worker uses a dedicated non-Production Worker and exact E2E origin", () => {
  assert.equal(config.name, "belybuz-api-e2e-isolated");
  assert.equal(config.workers_dev, true);
  assert.equal(config.vars.APP_ENV, "e2e");
  assert.equal(config.vars.CORS_ORIGIN, "https://854c1fd5.prochelia.pages.dev");
  assert.notEqual(config.vars.CORS_ORIGIN, "https://prochelia.pages.dev");
  assert.doesNotMatch(config.vars.CORS_ORIGIN, /production|localhost/i);
});

test("E2E Worker pins only its dedicated EU D1 database", () => {
  assert.deepEqual(config.d1_databases, [{
    binding: "DB",
    database_name: "belybuz-e2e-isolated-eu",
    database_id: "2367e26d-10b6-4766-8bce-2eb498327f93"
  }]);
  assert.doesNotMatch(workflow, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
});

test("E2E Worker pins only dedicated EU backup and evidence buckets", () => {
  assert.deepEqual(config.r2_buckets, [
    { binding: "BACKUP_BUCKET", bucket_name: "belybuz-e2e-isolated-backups-eu", jurisdiction: "eu" },
    { binding: "HOME_SERVICE_EVIDENCE_BUCKET", bucket_name: "belybuz-e2e-isolated-evidence-eu", jurisdiction: "eu" }
  ]);
});

test("E2E Worker enables invocation observability", () => {
  assert.equal(config.observability?.logs?.enabled, true);
  assert.equal(config.observability?.logs?.invocation_logs, true);
});

test("Deployment is manual-only, exact-branch gated and requires the explicit confirmation token", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /confirmation:/);
  assert.match(workflow, /DEPLOY_BELYBUZ_E2E_ISOLATED_WORKER_ONLY/);
  assert.match(workflow, /github\.event_name == 'workflow_dispatch'/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/belybuz\/e2e-isolated-worker-20261217'/);
  assert.match(workflow, /inputs\.confirmation == 'DEPLOY_BELYBUZ_E2E_ISOLATED_WORKER_ONLY'/);
  assert.match(workflow, /github\.event_name != 'workflow_dispatch'/);
});

test("Deployment checks the exact D1 identity and both EU R2 buckets before deployment", () => {
  assert.match(workflow, /EXPECTED_DB_ID: 2367e26d-10b6-4766-8bce-2eb498327f93/);
  assert.match(workflow, /EXPECTED_DB_NAME: belybuz-e2e-isolated-eu/);
  assert.match(workflow, /EXPECTED_BACKUP_BUCKET: belybuz-e2e-isolated-backups-eu/);
  assert.match(workflow, /EXPECTED_EVIDENCE_BUCKET: belybuz-e2e-isolated-evidence-eu/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /applied == 31/);
});

test("Deployment promotes only the exact build SHA and verifies runtime health and readiness", () => {
  assert.match(workflow, /wrangler@4 deploy --config wrangler\.belybuz-e2e-isolated-worker\.jsonc/);
  assert.match(workflow, /APP_BUILD_SHA:\$GITHUB_SHA/);
  assert.match(workflow, /version_id.*percentage:100/);
  assert.match(workflow, /\.build_sha == \$sha/);
  assert.match(workflow, /api\/readiness/);
  assert.match(workflow, /\.writes == false/);
});

test("E2E acceptance covers tenant isolation, idempotency, anonymous and foreign-tenant denial", () => {
  assert.match(workflow, /Tenant isolation: PASS/);
  assert.match(workflow, /Idempotency: PASS/);
  assert.match(workflow, /foreign-tenant\.json/);
  assert.match(workflow, /anonymous\.json/);
  assert.match(workflow, /test "\$status" = "403"/);
  assert.match(workflow, /test "\$status" = "401"/);
});

test("E2E workflow does not reference Production D1, Pages bindings or payment credentials", () => {
  assert.doesNotMatch(workflow, /04f52830-ef5a-4f17-a640-42bbc2381bba/);
  assert.doesNotMatch(workflow, /prochelia-api-preview/);
  assert.doesNotMatch(workflow, /STRIPE_SECRET_KEY|STRIPE_LIVE|PAYMENT_PROVIDER_SECRET/);
  assert.match(workflow, /No Pages binding, Production Worker, production D1, or payment credentials touched/);
});
