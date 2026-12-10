import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function securityPrepareMission(request, env) {");
const end = source.indexOf("\nasync function securityPresence(", start);
const route = source.slice(start, end);

test("mission security preparation fails closed before schema access until assignment ownership is proven", () => {
  assert.ok(start >= 0, "securityPrepareMission must exist");
  assert.ok(end > start, "securityPrepareMission boundary must exist");
  const auth = route.indexOf("requireRole(auth, ['gerante'])");
  const body = route.indexOf("const body = await readJson(request)");
  const required = route.indexOf("MISSION_SECURITY_FIELDS_REQUIRED");
  const guard = route.indexOf("MISSION_ASSIGNMENT_SCOPE_UNVERIFIED");
  const schema = route.indexOf("await ensureSecuritySchema(env)");
  const identity = route.indexOf("requireVerifiedIntervenant(env,intervenantId)");
  const insert = route.indexOf("INSERT INTO mission_security");
  assert.ok(auth >= 0 && body > auth && required > body);
  assert.ok(guard > required, "scope guard follows authentication and basic input validation");
  assert.ok(schema > guard, "guard must precede runtime DDL");
  assert.ok(identity > guard, "guard must precede identity lookup");
  assert.ok(insert > guard, "guard must precede mission-security writes");
  assert.match(route, /write_enabled:false/);
  assert.match(route, /cache-control':'no-store/);
});
