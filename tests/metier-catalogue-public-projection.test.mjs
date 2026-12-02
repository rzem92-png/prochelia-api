import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("authenticated métier catalogue exposes only allowlisted public reference fields", () => {
  const start = source.indexOf("async function metiers(request, env)");
  assert.ok(start >= 0, "metiers handler must exist");
  const end = source.indexOf("\nasync function ", start + 1);
  const body = source.slice(start, end < 0 ? source.length : end);

  assert.match(body, /requireAuthRole\(request,env,\['gerante','entreprise','client','intervenant'\]\)/,
    "catalogue remains restricted to authenticated platform roles");
  assert.match(body, /SELECT id,code,label,category FROM métier_catalog WHERE active=1/,
    "SQL projection must be explicit and exclude internal catalogue rules");
  assert.doesNotMatch(body, /SELECT\s+\*/i, "wildcard SQL projections are forbidden");
  assert.doesNotMatch(body, /rules_json|created_at|updated_at/,
    "internal rules and audit timestamps must not be exposed");
  assert.match(body, /id:row\.id,code:row\.code,label:row\.label,category:row\.category\?\?null/,
    "response must be rebuilt from the public allowlist");
  assert.match(body, /METIER_CATALOG_UNAVAILABLE/,
    "malformed or failed database results must fail closed");
});
