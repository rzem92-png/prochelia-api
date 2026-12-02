import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
const modules=[
  "public-brand-schema-readiness.js",
  "commercial-recruitment-schema-readiness.js",
  "national-continuity-schema-readiness.js",
  "strategic-schema-readiness.js",
  "operational-schema-readiness.js",
  "final-hardening-schema-readiness.js",
  "consolidated-schema-readiness.js",
  "master-complement-schema-readiness.js",
  "security-schema-readiness.js"
];

test("request-time Worker source contains no DDL or ensure-schema initializer",()=>{
  assert.doesNotMatch(source,/CREATE\s+(?:TABLE|INDEX)\s+IF\s+NOT\s+EXISTS/i);
  assert.doesNotMatch(source,/ALTER\s+TABLE/i);
  assert.doesNotMatch(source,/\bensure[A-Za-z0-9_]*Schema\b/);
});

test("all schema readiness helpers are wired into the Worker without runtime DDL",()=>{
  for(const name of ["publicBrandSchemaReady","commercialRecruitmentSchemaReady","nationalContinuitySchemaReady","strategicSchemaReady","operationalSchemaReady","finalHardeningSchemaReady","consolidatedSchemaReady","masterComplementSchemaReady","securitySchemaReady"]){
    assert.ok(source.includes(name),name+" missing from Worker");
  }
  assert.equal(modules.length,9);
});
