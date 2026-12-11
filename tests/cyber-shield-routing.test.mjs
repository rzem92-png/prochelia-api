import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("Cyber Shield route and enforcement are wired into the main API router", () => {
  assert.match(source, /import \{ enforceCyberShield, handleCyberShieldRoute \} from "\.\/cyber-shield\.js"/);
  assert.match(source, /await enforceCyberShield\(request, env\)/);
  assert.match(source, /await handleCyberShieldRoute\([\s\S]*?getSessionUser\(request, env\)/);
  assert.match(source, /if \(!cyberEnforcement\.ok\) return cyberEnforcement\.response/);
  assert.match(source, /if \(cyberManagement\) return cyberManagement/);
});

test("Cyber Shield enforcement and management dispatch happen before tenant and business routes", () => {
  const enforcement = source.indexOf("await enforceCyberShield(request, env)");
  const management = source.indexOf("await handleCyberShieldRoute(");
  const organizations = source.indexOf("if (url.pathname === '/api/organizations')");
  assert.ok(enforcement >= 0 && management > enforcement && organizations > management);
});

test("Cyber Shield remains opt-in and does not create schema from request handlers", async () => {
  const shield = await readFile(new URL("../src/cyber-shield.js", import.meta.url), "utf8");
  assert.match(shield, /env\?\.CYBER_SHIELD_ENABLED !== "true"/);
  assert.match(shield, /env\?\.CYBER_SHIELD_ENABLED !== "true"\) return \{ ok: true \}/);
  assert.doesNotMatch(shield, /CREATE TABLE|CREATE INDEX|DROP TABLE|ALTER TABLE/i);
  assert.match(shield, /CF-Connecting-IP/);
  assert.doesNotMatch(shield, /X-Forwarded-For.*trusted|x-forwarded-for.*trusted/i);
});
