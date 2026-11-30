import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("unscoped FINANCE role is denied until tenant/resource authorization is implemented",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("function financeRoleAllowed");
  const end=source.indexOf("\nasync function financeAuth",start);
  const allowlist=source.slice(start,end);
  assert.equal(allowlist.includes("'FINANCE'"),false);
  assert.ok(allowlist.includes("'GERANTE'"));
  assert.ok(allowlist.includes("'ADMIN'"));
  const rowsStart=source.indexOf("async function financeRowsForUser");
  const rowsEnd=source.indexOf("\nfunction financeSummaryFromRows",rowsStart);
  const rows=source.slice(rowsStart,rowsEnd);
  assert.equal(rows.includes("['GERANTE','ADMIN','FINANCE'].includes(role)"),false);
  assert.ok(rows.includes("['GERANTE','ADMIN'].includes(role)"));
});

test("finance endpoints fail authorization before any finance schema readiness or data query for FINANCE role",()=>{
  const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
  const start=source.indexOf("async function financeAuth");
  const end=source.indexOf("\nfunction financeMoney",start);
  const auth=source.slice(start,end);
  assert.ok(auth.indexOf("financeRoleAllowed(auth.user.role)")<auth.indexOf("financeSchemaReady"));
  assert.ok(auth.includes("FORBIDDEN"));
});
