import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";
import { directoryList } from "../src/index.js";
import worker from "../src/index.js";

const post = (path, body, extraHeaders = {}) => new Request("https://example.test" + path, {
  method: "POST",
  headers: { "content-type": "application/json", ...extraHeaders },
  body: JSON.stringify(body ?? {})
});

test("permission route rejects unauthenticated caller", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "gerante", permissions: { anything: true } }),
    {},
    "/api/v7/check/permissions",
    null
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});

test("permission route ignores caller-supplied role and permission map", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "gerante", permissions: { delete_users: true } }),
    {},
    "/api/v7/check/permissions",
    { user: { id: "client-1", role: "client" } }
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "FORBIDDEN");
});

test("permission route uses manager role from authenticated session", async () => {
  const response = await handleV7Route(
    post("/api/v7/check/permissions", { role: "client", permissions: { delete_users: false }, permission: "delete_users" }),
    {},
    "/api/v7/check/permissions",
    { user: { id: "manager-1", role: "gerante" } }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.role, "gerante");
});

test("audit route rejects unauthenticated caller", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST", actorId: "forged", actorRole: "gerante" }),
    {},
    "/api/v7/security/audit",
    null
  );
  assert.equal(response.status, 401);
});

test("audit route rejects non-manager session", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST", actorId: "forged", actorRole: "gerante" }),
    {},
    "/api/v7/security/audit",
    { user: { id: "client-1", role: "client" } }
  );
  assert.equal(response.status, 403);
});

test("audit route requires an explicit organization scope", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST_ACTION" }),
    { DB: {} },
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "ORGANIZATION_CONTEXT_REQUIRED");
});

test("audit event is durably stored only after verifying active manager membership", async () => {
  const calls = [];
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async first() {
                calls.push({ type: "membership", sql, values });
                return { membership_id: "membership-1", organization_id: "org-1", user_id: "manager-real", organization_role: "OWNER", organization_status: "active", membership_status: "active" };
              },
              async run() {
                calls.push({ type: "insert", sql, values });
                return { success: true };
              }
            };
          }
        };
      }
    }
  };
  const response = await handleV7Route(
    post("/api/v7/security/audit", {
      action: "TEST_ACTION",
      actorId: "forged",
      actorRole: "admin",
      entityType: "MISSION",
      entityId: "mission-1",
      result: "OK"
    }, { "x-belybuz-organization-id": "org-1" }),
    env,
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.persisted, true);
  assert.equal(body.audit.actorId, "manager-real");
  assert.equal(body.audit.actorRole, "gerante");
  assert.equal(body.audit.organizationId, "org-1");
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /organization_memberships/);
  assert.deepEqual(calls[0].values, ["manager-real", "org-1"]);
  assert.match(calls[1].sql, /INSERT INTO security_audit/);
  assert.equal(calls[1].values[1], "TEST_ACTION");
  assert.equal(calls[1].values[2], "manager-real");
  assert.equal(calls[1].values[3], "gerante");
  const metadata = JSON.parse(calls[1].values[5]);
  assert.equal(metadata.organization_id, "org-1");
  assert.equal(metadata.entity_type, "MISSION");
  assert.equal(metadata.entity_id, "mission-1");
});

test("audit route refuses membership failures and never reports persistence success", async () => {
  const env = {
    DB: {
      prepare() {
        return { bind() { return { async first() { return null; } }; } };
      }
    }
  };
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST_ACTION" }, { "x-belybuz-organization-id": "org-1" }),
    env,
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "ORGANIZATION_MEMBERSHIP_REQUIRED");
});

test("audit route returns unavailable when durable insert fails", async () => {
  const env = {
    DB: {
      prepare() {
        return {
          bind() {
            return {
              async first() { return { membership_id: "membership-1", organization_id: "org-1", user_id: "manager-real", organization_role: "OWNER", organization_status: "active", membership_status: "active" }; },
              async run() { throw new Error("write failed"); }
            };
          }
        };
      }
    }
  };
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST_ACTION" }, { "x-belybuz-organization-id": "org-1" }),
    env,
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "AUDIT_PERSISTENCE_FAILED");
});


test("directory listing rejects anonymous callers and memberships without directory permission before directory queries", async () => {
  const queries=[];
  const env={DB:{prepare(sql){queries.push(sql);return {bind(){return this;},async all(){return {results:[]};},async first(){return null;}};}}};
  const unauth=await directoryList(
    new Request("https://example.test/api/clients"),env,"clients",async()=>null
  );
  assert.equal(unauth.status,401);
  const denied=await directoryList(
    new Request("https://example.test/api/clients"),env,"clients",
    async()=>({user:{id:"client-1",role:"client"}}),
    async()=>({ok:false,status:403,error:"ORGANIZATION_PERMISSION_DENIED"})
  );
  assert.equal(denied.status,403);
  assert.equal(queries.length,0);
});

test("directory listing validates offsets before tenant-scoped reads and returns bounded pagination", async () => {
  const rows=Array.from({length:101},(_,i)=>({id:"client-"+i}));
  let boundValues, query;
  const env={DB:{prepare(sql){query=sql;return {bind(...values){boundValues=values;return this;},async all(){return {results:rows};}};}}};
  const session=async()=>({user:{id:"owner-1",role:"client"}});
  const tenant=async()=>({ok:true,tenant:{organization_id:"org-a"}});
  const invalid=await directoryList(
    new Request("https://example.test/api/clients?offset=not-a-number"),env,"clients",session,tenant
  );
  assert.equal(invalid.status,400);
  const response=await directoryList(
    new Request("https://example.test/api/clients"),env,"clients",session,tenant
  );
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items.length,100);
  assert.equal(body.has_more,true);
  assert.equal(body.next_offset,100);
  assert.deepEqual(boundValues,["org-a",101,0]);
  assert.match(query,/JOIN organization_resource_links org_link/);
  assert.match(query,/org_link\.resource_type = 'client'/);
  assert.match(query,/SELECT c\.id,c\.city,c\.postal_code,u\.first_name,u\.last_name/);
  assert.doesNotMatch(query,/u\.email|u\.phone|c\.address|user_status/);
  const large=await directoryList(
    new Request("https://example.test/api/clients?offset=50001"),env,"clients",session,tenant
  );
  assert.equal(large.status,200);
  assert.deepEqual(boundValues,["org-a",101,50001]);
});

test("intervenant directory returns deterministic pagination and enforces active organization links", async () => {
  let query, boundValues;
  const env={DB:{prepare(sql){query=sql;return {bind(...values){boundValues=values;return this;},async all(){return {results:[{id:"provider-1"}]};}};}}};
  const response=await directoryList(
    new Request("https://example.test/api/intervenants"),
    env,
    "intervenants",
    async()=>({user:{id:"owner-1",role:"client"}}),
    async()=>({ok:true,tenant:{organization_id:"org-b"}})
  );
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items[0].id,"provider-1");
  assert.equal(body.has_more,false);
  assert.equal(body.next_offset,null);
  assert.match(query,/FROM intervenants i JOIN users u/);
  assert.match(query,/JOIN organization_resource_links org_link/);
  assert.match(query,/org_link\.resource_type = 'intervenant'/);
  assert.match(query,/SELECT i\.id,i\.professional_status,i\.service_area,u\.first_name,u\.last_name/);
  assert.doesNotMatch(query,/u\.email|u\.phone|i\.description|i\.hourly_rate|validation_status/);
  assert.deepEqual(boundValues,["org-b",101,0]);
});

test("directory listing rejects unknown resource collections", async () => {
  const env={DB:{prepare(){throw new Error("DB must not be queried");}}};
  const response=await directoryList(
    new Request("https://example.test/api/unknown"),
    env,
    "unknown",
    async()=>({user:{id:"owner-1",role:"client"}}),
    async()=>({ok:true,tenant:{organization_id:"org-a"}})
  );
  assert.equal(response.status,400);
  assert.equal((await response.json()).error,"INVALID_DIRECTORY_KIND");
});



test("support cases reject unverified tenant resource links and bound caller input", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/index.js", import.meta.url), "utf8"
  );
  const start = source.indexOf("async function supportCreate(request,env){");
  const end = source.indexOf("\nasync function supportAutoResolve(", start);
  assert.ok(start >= 0 && end > start, "supportCreate implementation must remain inspectable");
  const implementation = source.slice(start, end);
  assert.match(implementation, /!\['LOW','MEDIUM','HIGH','CRITICAL'\]\.includes\(severity\)/);
  assert.match(implementation, /slice\(0,80\)/);
  assert.match(implementation, /slice\(0,2000\)/);
  assert.match(implementation, /\.bind\(id,a\.role,a\.auth\.user\.id,null,null,null,category/);
  assert.doesNotMatch(implementation, /\.bind\(id,a\.role,a\.auth\.user\.id,b\.company_id/);
  const listStart = source.indexOf("async function supportList(request,env){");
  const listEnd = source.indexOf("\nasync function supportResolve(", listStart);
  const listRoute = source.slice(listStart, listEnd);
  assert.match(listRoute, /const isManager=a\.role==='ADMIN'/);
  const resolveStart = source.indexOf("async function supportResolve(request,env){");
  const resolveEnd = source.indexOf("\nasync function supportDashboard(", resolveStart);
  const resolveRoute = source.slice(resolveStart, resolveEnd);
  assert.match(resolveRoute, /if\(a\.role!=='ADMIN'\)/);
  const dashboardStart = source.indexOf("async function supportDashboard(request,env){");
  const dashboardEnd = source.indexOf("\nconst __procheliaComplementHandle", dashboardStart);
  const dashboardRoute = source.slice(dashboardStart, dashboardEnd);
  assert.match(dashboardRoute, /if\(a\.role!=='ADMIN'\)/);
});

test("Copilot cannot accept caller-supplied execution_verified as proof of downstream action", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/index.js", import.meta.url), "utf8"
  );
  const start = source.indexOf("async function supportAutoResolve(");
  const end = source.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "supportAutoResolve implementation must remain inspectable");
  const implementation = source.slice(start, end);
  assert.ok(implementation.includes("const verified=false;"));
  assert.ok(!implementation.includes("context?.execution_verified"));
  assert.ok(!implementation.includes("context:context||{}"));
  assert.ok(implementation.includes("NO_VERIFIED_DOWNSTREAM_ACTION"));
  assert.ok(implementation.includes("requires_manager=1"));
});

test("Finance data reads fail closed instead of silently reporting empty financial data", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/index.js", import.meta.url), "utf8"
  );
  const start = source.indexOf("async function financeRowsForUser(env, user)");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  assert.ok(start >= 0 && end > start, "financeRowsForUser must remain inspectable");
  const reads = source.slice(start, end);
  assert.equal((reads.match(/throw new Error\('FINANCE_DATA_UNAVAILABLE'\)/g) || []).length, 3,
    "payment, ledger and payout query failures must all abort the financial response");
  assert.doesNotMatch(reads, /catch\s*\(_\)\s*\{\s*\}/,
    "no financial read error may be converted into an empty result");
  assert.match(source, /error\?\.message === 'FINANCE_DATA_UNAVAILABLE'[\s\S]*?FINANCE_DATA_UNAVAILABLE[\s\S]*?},503,\{'cache-control':'no-store'\}\)/);
});

test("Only platform ADMIN can reach legacy platform-wide Finance queries or case resolution", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/index.js", import.meta.url), "utf8"
  );
  const rowsStart = source.indexOf("async function financeRowsForUser(env, user)");
  const rowsEnd = source.indexOf("\nfunction financeSummaryFromRows", rowsStart);
  assert.ok(rowsStart >= 0 && rowsEnd > rowsStart);
  const rows = source.slice(rowsStart, rowsEnd);
  assert.equal((rows.match(/role === 'ADMIN'/g) || []).length, 3,
    "only platform ADMIN may use unscoped payment, ledger and payout reads");
  assert.doesNotMatch(rows, /role\s*===?\s*['\"](?:GERANTE|FINANCE)['\"]|['\"](?:GERANTE|FINANCE)['\"]\s*,\s*['\"]ADMIN['\"]/,
    "organization-facing roles must never select platform-wide Finance rows");
  const resolveStart = source.indexOf("async function financeProblemResolve(request,env)");
  const resolveEnd = source.indexOf("\nasync function handleFinanceWorkspace", resolveStart);
  assert.ok(resolveStart >= 0 && resolveEnd > resolveStart);
  const resolution = source.slice(resolveStart, resolveEnd);
  assert.match(resolution, /const manager=role === 'ADMIN'/);
  assert.doesNotMatch(resolution, /role\s*===?\s*['\"](?:GERANTE|FINANCE)['\"]/);
});

test("Finance routes use authenticated tenant policy instead of an unconditional global preflight", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/index.js", import.meta.url), "utf8"
  );
  assert.doesNotMatch(source, /url\.pathname\s*===\s*['"]\/api\/finance['"]/);
  assert.doesNotMatch(source, /preflightPath\s*===\s*['"]\/api\/finance['"]/);
  assert.match(source, /const fw\s*=\s*await handleFinanceWorkspace\(request,\s*env\)/);

  const authStart = source.indexOf("async function financeAuth(request, env)");
  const authEnd = source.indexOf("\nfunction financeMoney(", authStart);
  assert.ok(authStart >= 0 && authEnd > authStart, "financeAuth policy must remain inspectable");
  const authPolicy = source.slice(authStart, authEnd);
  assert.match(authPolicy, /getSessionUser\(request,\s*env\)/);
  assert.match(authPolicy, /UNAUTHENTICATED/);
  assert.match(authPolicy, /role === 'SUPPORT'[\s\S]*?FORBIDDEN/);
  assert.match(authPolicy, /\['FINANCE','GERANTE','SOCIETE','COMPANY'\]\.includes\(role\)[\s\S]*?FINANCE_TENANT_SCOPE_REQUIRED/);
  assert.match(authPolicy, /financeWorkspaceSchemaReady\(env\)/);
});


test("V7 never treats caller-supplied payment or QR claims as verified provider evidence", async () => {
  const routes = await (await import("node:fs/promises")).readFile(
    new URL("../src/v7-routes.js", import.meta.url), "utf8"
  );
  const paymentStart = routes.indexOf('path === "/api/v7/check/payment"');
  const qrStart = routes.indexOf('path === "/api/v7/check/qr"');
  assert.ok(paymentStart >= 0 && qrStart >= 0);
  const paymentBlock = routes.slice(routes.lastIndexOf("if (", paymentStart), routes.indexOf("\n    }", paymentStart) + 6);
  const qrBlock = routes.slice(routes.lastIndexOf("if (", qrStart), routes.indexOf("\n    }", qrStart) + 6);
  assert.match(paymentBlock, /PAYMENT_PROVIDER_VERIFICATION_REQUIRED/);
  assert.match(paymentBlock, /status: 503/);
  assert.doesNotMatch(paymentBlock, /checkPayment\(/);
  assert.match(qrBlock, /QR_SIGNATURE_VERIFICATION_REQUIRED/);
  assert.match(qrBlock, /status: 503/);
  assert.doesNotMatch(qrBlock, /checkQr\(/);
});

test("V7 pre-mission checks are authenticated advisory checks and never authorize mission execution", async () => {
  const routes = await (await import("node:fs/promises")).readFile(
    new URL("../src/v7-routes.js", import.meta.url), "utf8"
  );
  const core = await (await import("node:fs/promises")).readFile(
    new URL("../src/v7.js", import.meta.url), "utf8"
  );
  const start = routes.indexOf('path === "/api/v7/check/pre-mission"');
  const block = routes.slice(routes.lastIndexOf("if (", start), routes.indexOf("\n\n    // =================================================", start));
  assert.match(block, /if \(!auth\?\.user\)/);
  assert.match(block, /missionAuthorized: false/);
  assert.match(block, /advisoryOnly: true/);
  assert.match(core, /preMissionChecksPassed:\s*true/);
  assert.match(core, /advisoryOnly:\s*true/);
  assert.doesNotMatch(core, /missionAuthorized:\s*true/);
});


test("organization bootstrap supports multiple isolated tenants without legacy ownership backfill", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/index.js", import.meta.url), "utf8"
  );
  const start = source.indexOf("async function organizationsRoute(request, env)");
  const end = source.indexOf("\nasync function handle(request,env)", start);
  assert.ok(start >= 0 && end > start, "organizationsRoute must remain inspectable");
  const route = source.slice(start, end);
  assert.ok(route.includes("lower(role) = 'gerante'"));
  assert.ok(route.includes("initialManager.id !== auth.user.id"));
  assert.ok(route.includes("const organizationId = crypto.randomUUID()"));
  assert.ok(route.includes("await env.DB.batch(["));
  assert.ok(route.includes("INSERT INTO organizations"));
  assert.ok(route.includes("INSERT INTO organization_memberships"));
  assert.ok(!route.includes("SELECT COUNT(*) AS total FROM organizations"));
  assert.ok(!route.includes("belybuz-initial-organization"));
  assert.ok(!route.includes("INSERT INTO organization_resource_links"));
});
