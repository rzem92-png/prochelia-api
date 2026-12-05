import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { containsSensitiveInput } from "../src/belybuz/nexus-supra-input-guard.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("NEXUS runtime is durable and schedules a recurring heartbeat", async () => {
  const agent = await read("../src/belybuz/nexus-supra-agent.js");
  assert.match(agent, /export class NexusSupraAgent extends Agent/);
  assert.match(agent, /async heartbeat\(\)/);
  assert.match(agent, /url\.pathname\.endsWith\("\/heartbeat"\)/);
  assert.match(agent, /this\.setState\(/);
  assert.match(agent, /SELECT 1 AS ok/);
  assert.match(agent, /sqlite_master/);
  assert.match(agent, /name IN \(\?, \?, \?, \?, \?\) ORDER BY name/);
  assert.match(agent, /\.bind\(\.\.\.REQUIRED_TABLES\)/);
});

test("NEXUS heartbeat and reasoning contain no business or financial write path or external tools", async () => {
  const agent = await read("../src/belybuz/nexus-supra-agent.js");
  const executable = agent.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(executable, /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|REPLACE\s+INTO)\b/i);
  assert.doesNotMatch(executable, /env\.(STRIPE|GITHUB|CLOUDFLARE_API_TOKEN)/i);
  assert.match(agent, /MAX_REASONING_CALLS_PER_HOUR = 3/);
  assert.match(agent, /MAX_REASONING_CALLS_PER_DAY = 12/);
  assert.match(agent, /MAX_REASONING_OUTPUT_TOKENS = 512/);
  assert.match(agent, /@cf\/openai\/gpt-oss-20b/);
  assert.ok(agent.includes("result?.choices?.[0]?.message?.content"));
  assert.doesNotMatch(agent, /reasoning_content/);
  assert.match(agent, /AI_BINDING_NOT_CONFIGURED/);
  assert.match(agent, /REASONING_BUDGET_EXHAUSTED/);
  assert.match(agent, /reasoningModelStatus: "CONNECTED_PREVIEW"/);
  assert.match(agent, /business_writes: false/);
  assert.match(agent, /financial_execution: false/);
});

test("NEXUS route is limited to authenticated GERANTE and ADMIN sessions", async () => {
  const worker = await read("../src/nexus-entry.js");
  const api = await read("../src/index.js");
  assert.match(worker, /pathname\.startsWith\("\/agents\/nexus-supra\/"\)/);
  assert.match(worker, /getAgentByName\(env\.NexusSupra, "executive"\)/);
  assert.match(worker, /onBeforeRequest:\s*authorize/);
  assert.match(worker, /onBeforeConnect:\s*authorize/);
  assert.match(api, /getSessionUser\(request, env\)/);
  assert.match(api, /\["GERANTE", "ADMIN"\]\.includes\(role\)/);
  assert.match(api, /securityOriginAllowed\(request, env\)/);
  assert.doesNotMatch(api, /from ["']agents["']/);
});

test("Workers AI is bound only in generated Preview config, never in the production config", async () => {
  const production = JSON.parse(await read("../wrangler.jsonc"));
  const generator = await read("../scripts/generate-preview-wrangler-config.mjs");
  assert.equal(production.ai, undefined);
  assert.match(generator, /ai: \{ binding: "AI" \}/);
  assert.match(generator, /name: "prochelia-api-preview"/);
  assert.match(generator, /preview\.ai\?\.binding !== "AI"/);
});

test("Production and Preview configs declare the same additive SQLite agent class", async () => {
  const production = JSON.parse(await read("../wrangler.jsonc"));
  const previewGenerator = await read("../scripts/generate-preview-wrangler-config.mjs");
  assert.ok(production.compatibility_flags.includes("nodejs_compat"));
  assert.ok(production.durable_objects.bindings.some((binding) =>
    binding.name === "NexusSupra" && binding.class_name === "NexusSupraAgent"));
  assert.ok(production.triggers.crons.includes("0 * * * *"));
  assert.ok(production.migrations.some((migration) =>
    migration.tag === "v1" && migration.new_sqlite_classes.includes("NexusSupraAgent")));
  assert.match(previewGenerator, /name: "NexusSupra", class_name: "NexusSupraAgent"/);
  assert.match(previewGenerator, /new_sqlite_classes: \["NexusSupraAgent"\]/);
  assert.match(previewGenerator, /triggers: \{ crons: \["0 \* \* \* \*"] \}/);
  assert.match(previewGenerator, /https:\/\/979f6dc7\.prochelia\.pages\.dev/);
});

test("NEXUS keeps tenant and external authorities explicitly blocked", async () => {
  const agent = await read("../src/belybuz/nexus-supra-agent.js");
  assert.match(agent, /business_profiles/);
  assert.match(agent, /SELECT COUNT\(\*\) AS count, MAX\(name\) AS latest FROM d1_migrations/);
  assert.match(agent, /id: "MIGRATION_REGISTRY"/);
  assert.match(agent, /id: "TENANT_ISOLATION", status: "NOT_VERIFIED"/);
  assert.match(agent, /github_read_evidence: "NOT_CONNECTED"/);
  assert.match(agent, /cloudflare_read_evidence: "NOT_CONNECTED"/);
  assert.match(agent, /stripe_sandbox: "NOT_CONNECTED"/);
  assert.match(agent, /business_writes: "DISABLED"/);
  assert.match(agent, /production_actions: "DISABLED"/);
});

test("NEXUS origin policy accepts only this project's hashed Pages previews in Preview", async () => {
  const { securityOriginAllowed } = await import("../src/index.js");
  const request = (origin) => new Request("https://api.example.test/agents/nexus-supra/executive/status", {
    headers: origin ? { origin } : {}
  });
  assert.equal(securityOriginAllowed(request("https://979f6dc7.prochelia.pages.dev"), {
    APP_ENV: "preview",
    CORS_ORIGIN: "https://known-preview.prochelia.pages.dev"
  }), true);
  assert.equal(securityOriginAllowed(request("https://979f6dc7.prochelia.pages.dev"), {
    APP_ENV: "production",
    CORS_ORIGIN: "https://known-preview.prochelia.pages.dev"
  }), false);
  assert.equal(securityOriginAllowed(request("https://evil.example"), {
    APP_ENV: "preview",
    CORS_ORIGIN: "https://known-preview.prochelia.pages.dev"
  }), false);
  assert.equal(securityOriginAllowed(request("http://979f6dc7.prochelia.pages.dev"), {
    APP_ENV: "preview",
    CORS_ORIGIN: "https://known-preview.prochelia.pages.dev"
  }), false);
});

test("Dedicated NEXUS Preview worker is isolated from Production and does not depend on R2", async () => {
  const dedicated = JSON.parse(await read("../wrangler.nexus-preview.jsonc"));
  const production = JSON.parse(await read("../wrangler.jsonc"));
  assert.equal(dedicated.name, "belybuz-nexus-supra-preview");
  assert.equal(dedicated.ai.binding, "AI");
  assert.equal(dedicated.vars.APP_ENV, "preview");
  assert.equal(dedicated.d1_databases[0].database_id, "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f");
  assert.notEqual(dedicated.d1_databases[0].database_id, production.d1_databases[0].database_id);
  assert.equal(dedicated.r2_buckets, undefined);
  assert.ok(dedicated.durable_objects.bindings.some((binding) => binding.name === "NexusSupra" && binding.class_name === "NexusSupraAgent"));
  assert.ok(dedicated.triggers.crons.includes("0 * * * *"));
});

test("NEXUS Preview deployment is manual, confirmation-gated, and never targets Production", async () => {
  const workflow = await read("../.github/workflows/deploy-nexus-preview-manual.yml");
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /DEPLOY_NEXUS_PREVIEW_ONLY/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /wrangler\.nexus-preview\.jsonc/);
  assert.doesNotMatch(workflow, /wrangler\.jsonc/);
  assert.doesNotMatch(workflow, /stripe_api_write|livemode:\s*true/);
});

test("NEXUS rejects common personal data and credentials before invoking Workers AI", async () => {
  const agent = await read("../src/belybuz/nexus-supra-agent.js");
  const guard = await read("../src/belybuz/nexus-supra-input-guard.js");
  assert.ok(agent.includes("SENSITIVE_INPUT_NOT_ALLOWED"));
  assert.ok(agent.includes("containsSensitiveInput(payload.task)"));
  assert.ok(guard.includes("[A-Z0-9._%+-]+@"));
  assert.ok(guard.includes("github_pat_"));
  assert.ok(guard.includes("PRIVATE KEY"));
  assert.ok(guard.includes("+33"));
});

test("NEXUS sensitive-input guard rejects email, French phone, Stripe/GitHub credentials and private keys", () => {
  assert.equal(containsSensitiveInput("Analyse le parcours client test@example.test"), true);
  assert.equal(containsSensitiveInput("Appeler au 0612345678"), true);
  assert.equal(containsSensitiveInput("clé sk_live_12345678901234567890"), true);
  assert.equal(containsSensitiveInput("token github_pat_abcdefghijklmnopqrstuvwxyz123456"), true);
  assert.equal(containsSensitiveInput("-----BEGIN PRIVATE KEY-----"), true);
  assert.equal(containsSensitiveInput("Prioriser la correction des tests de sécurité Preview"), false);
});
