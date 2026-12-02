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
  "security-schema-readiness.js",
  "payment-schema-readiness.js"
];
const ddlPattern=/\b(?:CREATE\s+(?:TABLE|INDEX)\s+(?:IF\s+NOT\s+EXISTS\s+)?[A-Za-z_"]|ALTER\s+TABLE\s+[A-Za-z_"])/i;
const ddlOrDmlPattern=/\b(?:CREATE\s+(?:TABLE|INDEX)\s+(?:IF\s+NOT\s+EXISTS\s+)?[A-Za-z_"]|ALTER\s+TABLE\s+[A-Za-z_"]|INSERT\s+INTO\b|UPDATE\s+[A-Za-z_"]|DELETE\s+FROM\b)/i;

test("request-time Worker source contains no executable schema DDL",()=>{
  assert.doesNotMatch(source,ddlPattern);
  assert.doesNotMatch(source,/\bensure[A-Za-z0-9_]*Schema\b/);
});

test("all schema readiness helpers are read-only and wired into the Worker",()=>{
  for(const name of ["publicBrandSchemaReady","commercialRecruitmentSchemaReady","nationalContinuitySchemaReady","strategicSchemaReady","operationalSchemaReady","finalHardeningSchemaReady","consolidatedSchemaReady","masterComplementSchemaReady","securitySchemaReady","paymentSchemaReady"]){
    assert.ok(source.includes(name),name+" missing from Worker");
  }
  for(const moduleName of modules){
    const moduleSource=readFileSync(new URL("../src/"+moduleName,import.meta.url),"utf8");
    assert.doesNotMatch(moduleSource,ddlOrDmlPattern,moduleName+" contains DDL/DML");
  }
  assert.equal(modules.length,10);
});
