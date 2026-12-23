import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("NEXUS Durable Object runtime uses the Agents SDK and bounded Workers AI", async () => {
  const agent = await read("../src/belybuz/nexus-supra-agent.js");
  const pkg = JSON.parse(await read("../package.json"));
  assert.match(agent, /export class NexusSupraAgent extends Agent/);
  assert.match(agent, /this\.env\.AI\.run/);
  assert.match(agent, /@cf\/openai\/gpt-oss-20b/);
  assert.match(agent, /MAX_REASONING_CALLS_PER_HOUR = 3/);
  assert.match(agent, /MAX_REASONING_CALLS_PER_DAY = 12/);
  assert.match(agent, /MAX_REASONING_OUTPUT_TOKENS = 512/);
  assert.match(agent, /SENSITIVE_INPUT_NOT_ALLOWED/);
  assert.match(agent, /scheduleEvery\(300, "supervisorHeartbeat"/);
  assert.equal(pkg.dependencies.agents, "0.35.0");
});

test("NEXUS Durable Object identity is derived from a live authenticated OWNER membership", async () => {
  const entry = await read("../src/nexus-entry.js");
  const api = await read("../src/index.js");
  assert.match(entry, /resolveNexusSupraTenant\(request, env\)/);
  assert.match(entry, /segments\[3\] = `org-\$\{tenant\.organization_id\}`/);
  assert.match(entry, /x-nexus-tenant-id/);
  assert.match(entry, /onBeforeRequest: authorize/);
  assert.match(entry, /onBeforeConnect: authorize/);
  assert.match(api, /getSessionUser\(request, env\)/);
  assert.match(api, /resolveDirectoryTenantContext\(request, env, auth\.user\)/);
  assert.match(api, /resolved\.membershipRole !== "OWNER"/);
  assert.match(api, /NEXUS_OWNER_PERMISSION_REQUIRED/);
});

test("NEXUS Preview config is isolated from Production and enables only Workers AI plus per-tenant DO", async () => {
  const preview = JSON.parse(await read("../wrangler.nexus-preview.jsonc"));
  const production = JSON.parse(await read("../wrangler.jsonc"));
  assert.equal(preview.name, "belybuz-nexus-supra-preview");
  assert.equal(preview.main, "src/nexus-entry.js");
  assert.deepEqual(preview.ai, { binding: "AI" });
  assert.equal(preview.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
  assert.ok(preview.durable_objects.bindings.some((binding) =>
    binding.name === "NexusSupra" && binding.class_name === "NexusSupraAgent"));
  assert.ok(preview.migrations.some((migration) =>
    migration.tag === "v1" && migration.new_sqlite_classes.includes("NexusSupraAgent")));
  assert.ok(preview.triggers.crons.includes("*/15 * * * *"), "global tenant dispatcher must run on the configured 15-minute cadence");
  assert.equal(production.ai, undefined);
  assert.equal(production.durable_objects, undefined);
  assert.notEqual(preview.d1_databases[0].database_id, production.d1_databases[0].database_id);
});

test("NEXUS Agent has no general business mutation path and keeps approvals action-bound", async () => {
  const agent = await read("../src/belybuz/nexus-supra-agent.js");
  const approval = await read("../src/belybuz/nexus-approval-service.js");
  assert.match(agent, /tools_enabled: false/);
  assert.match(agent, /financial_execution: false/);
  assert.match(agent, /production_actions: false/);
  assert.match(approval, /payload_hash/);
  assert.match(approval, /TWO_PERSON_APPROVAL_REQUIRED/);
  assert.match(approval, /INSERT INTO supra_approval_votes/);
  assert.doesNotMatch(approval, /UPDATE\\s+supra_approval_votes/i);
  const migration = await read("../migrations-preview-canonical/0022_supra_persisted_approvals.sql");
  assert.match(migration, /trg_supra_approval_votes_no_update/);
});


test("NEXUS Preview accepts only HTTPS subdomains of the BELYBUZ Pages project", async () => {
  const api = await read("../src/index.js");
  const config = await read("../wrangler.nexus-preview.jsonc");
  assert.match(api, /rule\.startsWith\('https:\/\/\*\.'/);
  assert.match(api, /parsed\.protocol === 'https:'/);
  assert.match(api, /parsed\.origin === origin/);
  assert.match(api, /parsed\.hostname\.endsWith\(suffix\)/);
  assert.match(config, /https:\/\/\*\.prochelia\.pages\.dev/);
});
