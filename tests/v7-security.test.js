import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleV7Route } from "../src/v7-routes.js";
import { directoryList } from "../src/index.js";
import worker from "../src/index.js";

const workflow = await readFile(new URL("../.github/workflows/deploy-nexus-supra-preview.yml", import.meta.url), "utf8");

const post = (path, body) => new Request("https://example.test" + path, {
  method: "POST",
  headers: { "content-type": "application/json" },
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

test("audit actor is taken from authenticated session, not request body", async () => {
  const response = await handleV7Route(
    post("/api/v7/security/audit", { action: "TEST_ACTION", actorId: "forged", actorRole: "admin" }),
    {},
    "/api/v7/security/audit",
    { user: { id: "manager-real", role: "gerante" } }
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.audit.actorId, "manager-real");
  assert.equal(body.audit.actorRole, "gerante");
});


test("directory listing rejects anonymous and non-manager callers before database reads", async () => {
  const requests=[];
  const env={DB:{prepare(sql){requests.push(sql);return {bind(){return this;},async all(){return {results:[]};}};}}};
  const unauth=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>null);
  assert.equal(unauth.status,401);
  const denied=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>({user:{id:"client-1",role:"client"}}));
  assert.equal(denied.status,403);
  assert.equal(requests.length,0);
});

test("directory listing validates offsets and returns a bounded pagination contract", async () => {
  const rows=Array.from({length:101},(_,i)=>({id:"client-"+i}));
  let boundValues;
  const env={DB:{prepare(){return {bind(...values){boundValues=values;return this;},async all(){return {results:rows};}};}}};
  const invalid=await directoryList(new Request("https://example.test/api/clients?offset=not-a-number"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(invalid.status,400);
  const response=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items.length,100);
  assert.equal(body.has_more,true);
  assert.equal(body.next_offset,100);
  assert.deepEqual(boundValues,[101,0]);
  const large=await directoryList(new Request("https://example.test/api/clients?offset=50001"),env,"clients",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(large.status,200);
  assert.deepEqual(boundValues,[101,50001]);
});

test("intervenant directory returns the deterministic final-page contract", async () => {
  let query;
  const env={DB:{prepare(sql){query=sql;return {bind(){return this;},async all(){return {results:[{id:"provider-1"}]};}};}}};
  const response=await directoryList(new Request("https://example.test/api/intervenants"),env,"intervenants",async()=>({user:{id:"manager",role:"gerante"}}));
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items[0].id,"provider-1");
  assert.equal(body.has_more,false);
  assert.equal(body.next_offset,null);
  assert.match(query,/FROM intervenants i JOIN users u/);
});


function complaintSessionDb(role) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        async run() {
          calls.push({sql, values:[]});
          return {meta:{changes:1}};
        },
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM sessions s")) {
                return {
                  id:"user-1", role, email:"test@example.invalid",
                  first_name:"Test", last_name:"User", phone:null,
                  status:"active", created_at:"2026-01-01T00:00:00.000Z",
                  updated_at:"2026-01-01T00:00:00.000Z", session_id:"session-1"
                };
              }
              return null;
            },
            async run() {
              calls.push({sql, values});
              return {meta:{changes:1}};
            },
            async all() { return {results:[]}; }
          };
        }
      };
    }
  };
}

test("complaint creation fails closed for a client before any complaint insert", async () => {
  const DB = complaintSessionDb("client");
  const response = await worker.fetch(new Request("https://example.test/api/complaints", {
    method:"POST",
    headers:{
      "content-type":"application/json",
      cookie:"prochelia_session=belybuz-test-session"
    },
    body:JSON.stringify({
      category:"reclamation_client",
      client_id:"another-client",
      company_id:"another-company",
      mission_id:"another-tenant-mission"
    })
  }), {DB});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"RESOURCE_OWNERSHIP_REQUIRED");
  assert.equal(DB.calls.some(x=>/INSERT INTO complaints/i.test(x.sql)),false);
});

test("complaint creation fails closed for a company before any complaint insert", async () => {
  const DB = complaintSessionDb("entreprise");
  const response = await worker.fetch(new Request("https://example.test/api/complaints", {
    method:"POST",
    headers:{
      "content-type":"application/json",
      cookie:"prochelia_session=belybuz-test-session"
    },
    body:JSON.stringify({
      category:"reclamation_client",
      client_id:"foreign-client",
      company_id:"foreign-company",
      mission_id:"foreign-tenant-mission"
    })
  }), {DB});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"RESOURCE_OWNERSHIP_REQUIRED");
  assert.equal(DB.calls.some(x=>/INSERT INTO complaints/i.test(x.sql)),false);
});


test("tenant-scoped client directory fails closed before any unscoped database query", async () => {
  let reads = 0;
  const env = { DB: { prepare() { reads += 1; return { bind() { return this; }, async all() { return { results: [] }; } }; } } };
  const request = new Request("https://example.test/api/clients", {
    headers: { "x-belybuz-organization-id": "org-a" }
  });
  const response = await directoryList(request, env, "clients", async () => ({ user: { id: "manager", role: "gerante" } }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE");
  assert.equal(reads, 0);
});

test("tenant-scoped intervenant directory fails closed before any unscoped database query", async () => {
  let reads = 0;
  const env = { DB: { prepare() { reads += 1; return { bind() { return this; }, async all() { return { results: [] }; } }; } } };
  const request = new Request("https://example.test/api/intervenants", {
    headers: { "x-belybuz-organization-id": "org-a" }
  });
  const response = await directoryList(request, env, "intervenants", async () => ({ user: { id: "manager", role: "gerante" } }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE");
  assert.equal(reads, 0);
});



test("tenant-scoped business API requests fail closed before rate limiting or any D1 access", async () => {
  for (const path of ["/api/nexus-supra/status", "/api/missions", "/api/finance/summary", "/api/ops/case/execute"]) {
    let reads = 0;
    const DB = { prepare() { reads += 1; throw new Error("D1 must not be touched"); } };
    const response = await worker.fetch(new Request("https://example.test" + path, {
      method: "GET",
      headers: { "x-belybuz-organization-id": "org-a" }
    }), { DB });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE", path);
    assert.equal(reads, 0, path);
  }
});

test("tenant context endpoint remains available for membership-derived resolution", async () => {
  const DB = { prepare() { throw new Error("No session cookie means no membership lookup should occur"); } };
  const response = await worker.fetch(new Request("https://example.test/api/tenant/context", {
    headers: { "x-belybuz-organization-id": "org-a" }
  }), { DB });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHENTICATED");
});


test("NEXUS Preview validation is triggered by NEXUS-specific code, not generic tenant foundation edits", () => {
  const paths = workflow.split("  workflow_dispatch:")[0];
  assert.match(paths, /- "src\/nexus-entry\.js"/);
  assert.match(paths, /- "src\/belybuz\/nexus-supra-\*\.js"/);
  assert.match(paths, /- "wrangler\.nexus-preview\.jsonc"/);
  assert.match(paths, /- "tests\/nexus-supra-agent\.runtime\.test\.mjs"/);
  assert.doesNotMatch(paths, /- "src\/index\.js"/);
  assert.doesNotMatch(paths, /- "src\/tenant-context\.js"/);
});

test("NEXUS Preview workflow does not self-trigger on its own workflow-file edits", () => {
  const paths = workflow.split("  workflow_dispatch:")[0];
  assert.doesNotMatch(paths, /deploy-nexus-supra-preview/);
});


test("tenant-owned business routes fail closed when the organization header is omitted", async () => {
  for (const path of [
    "/api/clients", "/api/intervenants", "/api/missions", "/api/finance/summary",
    "/api/payments/status", "/api/wallet", "/api/payouts",
    "/api/nexus-supra/status", "/api/ops/case/execute", "/api/pricing",
    "/api/quotes", "/api/jobs", "/api/creator", "/api/events",
    "/api/live", "/api/gifts", "/api/transactions"
  ]) {
    let reads = 0;
    const DB = { prepare() { reads += 1; throw new Error("D1 must not be touched"); } };
    const response = await worker.fetch(new Request("https://example.test" + path), { DB });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE", path);
    assert.equal(reads, 0, path);
  }
});

test("future VTC API namespace fails closed before any D1 access until tenant-scoped handlers are enabled", async () => {
  for (const path of ["/api/vtc", "/api/vtc/quotes", "/api/vtc/bookings", "/api/vtc/drivers/onboarding", "/api/vtc/vehicles", "/api/vtc/payments"]) {
    let reads = 0;
    const DB = { prepare() { reads += 1; throw new Error("D1 must not be touched"); } };
    const response = await worker.fetch(new Request("https://example.test" + path), { DB });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE", path);
    assert.equal(reads, 0, path);
  }
});

test("tenant-owned business routes do not trust a client-supplied organization header", async () => {
  for (const path of ["/api/clients", "/api/missions", "/api/finance/summary", "/api/nexus-supra/status"]) {
    let reads = 0;
    const DB = { prepare() { reads += 1; throw new Error("D1 must not be touched"); } };
    const response = await worker.fetch(new Request("https://example.test" + path, {
      headers: { "x-belybuz-organization-id": "forged-org" }
    }), { DB });
    assert.equal(response.status, 503, path);
    assert.equal((await response.json()).error, "TENANT_DATA_SCOPE_UNAVAILABLE", path);
    assert.equal(reads, 0, path);
  }
});
