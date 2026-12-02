import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");

test("finance allowlist excludes every privileged role without tenant/resource scoping",()=>{
  const start=source.indexOf("function financeRoleAllowed");
  const end=source.indexOf("\nasync function financeAuth",start);
  const allowlist=source.slice(start,end);
  for(const role of ["FINANCE","GERANTE","ADMIN","SUPPORT"]) assert.equal(allowlist.includes(`'${role}'`),false,`${role} must remain denied`);
  for(const role of ["CLIENT","CLIENT_SOCIAL","SOCIETE","COMPANY","INTERVENANT"]) assert.ok(allowlist.includes(`'${role}'`),`${role} owner scope must remain`);
});

test("finance reads have no global manager branch and every source uses user-id predicates",()=>{
  const start=source.indexOf("async function financeRowsForUser");
  const end=source.indexOf("\nfunction financeSummaryFromRows",start);
  const rows=source.slice(start,end);
  assert.equal(rows.includes("1=1"),false);
  assert.equal(rows.includes("['GERANTE','ADMIN'].includes(role)"),false);
  assert.ok(rows.includes("FROM payment_transactions WHERE ${paymentScope}"));
  assert.match(rows,/FROM finance_workspace_entries WHERE user_id=\?/);
  assert.match(rows,/FROM payout_requests WHERE user_id=\?/);
});

test("finance auth rejects role before schema readiness or any finance data access",()=>{
  const start=source.indexOf("async function financeAuth");
  const end=source.indexOf("\nfunction financeMoney",start);
  const auth=source.slice(start,end);
  assert.ok(auth.indexOf("financeRoleAllowed(auth.user.role)")<auth.indexOf("financeSchemaReady"));
  assert.ok(auth.includes("FORBIDDEN"));
});

test("finance resolution lookup and update both retain the authenticated owner predicate",()=>{
  const start=source.indexOf("async function financeProblemResolve");
  const end=source.indexOf("\nasync function handleFinanceWorkspace",start);
  const resolve=source.slice(start,end);
  assert.match(resolve,/SELECT \* FROM finance_resolution_cases WHERE id=\? AND user_id=\? LIMIT 1/);
  assert.match(resolve,/UPDATE finance_resolution_cases SET status=\?,resolution=\?,resolved_at=CURRENT_TIMESTAMP WHERE id=\? AND user_id=\?/);
  assert.match(resolve,/\.bind\(status,resolution,id,auth\.user\.id\)\.run\(\)/);
  assert.match(resolve,/if\(!updated\.meta\?\.changes\)/);
  assert.ok(resolve.indexOf("if(!updated.meta?.changes)")<resolve.indexOf("await journal("),"journal must not run when owner-scoped update changes no row");
  assert.equal(resolve.includes("const manager="),false);
  assert.equal(resolve.includes("if(!owner&&!manager)"),false);
});


test("global finance summary stays hard-stopped before D1 until a tenant-scoped read model is proven",()=>{
  const mapStart=source.indexOf("const blockedOperationalMethods");
  const mapEnd=source.indexOf("if(Object.hasOwn(blockedOperationalMethods,supportContainmentPath)",mapStart);
  assert.ok(mapStart>=0 && mapEnd>mapStart);
  const map=source.slice(mapStart,mapEnd);
  assert.match(map, /'\\/api\\/finance\\/summary':\\['GET'\\]/);
  const guard=source.indexOf("if(Object.hasOwn(blockedOperationalMethods,supportContainmentPath)");
  const downstream=source.indexOf("return __procheliaProductionSafetyHandle(request,env)");
  assert.ok(guard>=0 && downstream>guard);
  assert.match(source.slice(guard,downstream), /OPERATIONAL_TENANT_SCOPE_NOT_READY/);
});
