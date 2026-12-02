import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const limiterSource = readFileSync(new URL("../src/production-rate-limit.js", import.meta.url), "utf8");
const modules = [
  "public-brand-schema-readiness.js",
  "commercial-recruitment-schema-readiness.js",
  "national-continuity-schema-readiness.js",
  "strategic-schema-readiness.js",
  "operational-schema-readiness.js",
  "final-hardening-schema-readiness.js",
  "consolidated-schema-readiness.js",
  "master-complement-schema-readiness.js",
  "security-schema-readiness.js",
  "payment-schema-readiness.js",
  "finance-read-integrity.js"
];

test("request-time Worker source has no schema initializer or executable DDL", () => {
  assert.doesNotMatch(source, /\bensure[A-Za-z0-9_]*Schema\b/i);
  assert.doesNotMatch(source, /\.(?:prepare|exec)\s*\(\s*["']\s*(?:CREATE|ALTER|DROP)\b/i);
});

test("hard-stop and HMAC limiter share one bounded canonical path policy", () => {
  assert.match(source, /import\s*\{\s*normalizeCanonicalApiPath\s*\}\s*from\s*["']\.\/canonical-route-path\.js["']/);
  assert.match(source, /normalizeCanonicalApiPath\(preflightPath\)/);
  assert.match(limiterSource, /import\s*\{\s*normalizeCanonicalApiPath\s*\}\s*from\s*["']\.\/canonical-route-path\.js["']/);
  assert.match(limiterSource, /normalizeCanonicalApiPath\(new URL\(request\.url\)\.pathname\)/);
  assert.doesNotMatch(source, /function normalizeSupportContainmentPath/);
  assert.doesNotMatch(limiterSource, /function normalizeRoutePath/);
});

test("all migration-backed schema readiness helpers are wired into the Worker", () => {
  for (const name of [
    "publicBrandSchemaReady",
    "commercialRecruitmentSchemaReady",
    "nationalContinuitySchemaReady",
    "strategicSchemaReady",
    "operationalSchemaReady",
    "finalHardeningSchemaReady",
    "consolidatedSchemaReady",
    "masterComplementSchemaReady",
    "securitySchemaReady",
    "paymentSchemaReady",
    "financeSchemaReady"
  ]) {
    assert.ok(source.includes(name), name + " missing from Worker");
  }
  for (const moduleName of modules) {
    const moduleSource = readFileSync(new URL("../src/" + moduleName, import.meta.url), "utf8");
    assert.doesNotMatch(moduleSource, /\b(?:CREATE\s+(?:TEMP(?:ORARY)?\s+)?(?:TABLE|INDEX)|ALTER\s+TABLE|DROP\s+(?:TABLE|INDEX))\b/i, moduleName + " contains DDL");
    assert.doesNotMatch(moduleSource, /\b(?:INSERT\s+INTO|UPDATE\s+["A-Za-z_][A-Za-z0-9_"]*\s+SET|DELETE\s+FROM|REPLACE\s+INTO)\b/i, moduleName + " contains DML");
  }
  assert.equal(modules.length, 11);
});
