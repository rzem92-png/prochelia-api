import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const api = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../migrations-preview-canonical/0027_nexus_advisory_tasks.sql", import.meta.url), "utf8");
const wrangler = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));

test("NEXUS advisory task endpoints require a server session and active manager tenant", () => {
  const handler = api.slice(api.indexOf("async function handleNexusAdvisoryTasks"), api.indexOf("async function handle(request,env)"));
  assert.match(handler, /getSessionUser\(request, env\)/);
  assert.match(handler, /resolveDirectoryTenantContext\(request, env, auth\.user\)/);
  assert.match(handler, /\["OWNER", "MANAGER"\]\.includes\(tenant\.membershipRole\)/);
  assert.match(handler, /WHERE id = \? AND tenant_id = \?/);
  assert.match(handler, /WHERE tenant_id = \?/);
});

test("NEXUS task persistence stores plans only and never enables execution", () => {
  assert.match(api, /INSERT INTO nexus_advisory_tasks/);
  assert.match(api, /execution_enabled: false/);
  assert.match(api, /mode: "ADVISORY_ONLY"/);
  assert.match(migration, /status TEXT NOT NULL DEFAULT 'ADVISORY_READY'/);
  assert.match(migration, /FOREIGN KEY \(tenant_id\) REFERENCES organizations\(id\)/);
  assert.match(migration, /FOREIGN KEY \(requested_by_user_id\) REFERENCES users\(id\)/);
  assert.match(migration, /trg_nexus_advisory_tasks_immutable/);
  assert.doesNotMatch(migration, /trg_nexus_advisory_tasks_no_delete/);
  assert.ok(wrangler.triggers.crons.includes("15 4 * * *"));
  assert.match(api, /DELETE FROM nexus_advisory_tasks WHERE expires_at <= CURRENT_TIMESTAMP/);
});

test("NEXUS task API rejects unsupported methods and oversized or unexpected payloads", () => {
  assert.match(api, /readNexusTaskJson\(request, 4096\)/);
  assert.match(api, /reader\.read\(\)/);
  assert.match(api, /INPUT_TOO_LARGE/);
  assert.match(api, /INVALID_NEXUS_TASK/);
  assert.match(api, /\["domains", "risk"\]\.includes\(key\)/);
  assert.match(api, /METHOD_NOT_ALLOWED/);
});
