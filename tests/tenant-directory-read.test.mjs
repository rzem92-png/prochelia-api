import test from "node:test";
import assert from "node:assert/strict";
import { directoryList } from "../src/index.js";

function fixture({ rows = [], fail = false } = {}) {
  const calls = [];
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind(...params) {
            return {
              async all() {
                calls.push({ sql, params });
                if (fail) throw new Error("simulated D1 error");
                return { results: rows };
              }
            };
          }
        };
      }
    }
  };
  return { env, calls };
}

const manager = async () => ({ user: { id: "manager-user", role: "gerante" } });
const tenantOwner = async () => ({ tenantContext: { organization_id: "org-a", membership_role: "OWNER" } });
const tenantManager = async () => ({ tenantContext: { organization_id: "org-a", membership_role: "MANAGER" } });
const responseBody = response => response.json();
const request = path => new Request("https://api.example.test" + path);

test("clients directory is filtered by the active organization and omits direct contact PII", async () => {
  const row = { id:"client-a", user_id:"user-a", city:"Toulouse", postal_code:"31000", first_name:"Alex", last_name:"Martin", user_status:"active" };
  const { env, calls } = fixture({ rows:[row] });
  const response = await directoryList(request("/api/clients"),env,"clients",manager,tenantOwner);
  const result = await responseBody(response);

  assert.equal(response.status,200);
  assert.deepEqual(result.scope,{type:"organization",organization_id:"org-a",role:"OWNER"});
  assert.deepEqual(result.items,[row]);
  assert.match(calls[0].sql,/FROM clients c JOIN users u/);
  assert.match(calls[0].sql,/WHERE c\.tenant_id = \?/);
  assert.deepEqual(calls[0].params,["org-a",101,0]);
  for (const column of ["u.email","u.phone","c.address"]) assert.equal(calls[0].sql.includes(column),false);
});

test("intervenants directory is filtered by the active organization", async () => {
  const { env, calls } = fixture({ rows:[{id:"provider-a",user_id:"user-provider",service_area:"Toulouse"}] });
  const response = await directoryList(request("/api/intervenants"),env,"intervenants",manager,tenantManager);
  const result = await responseBody(response);

  assert.equal(response.status,200);
  assert.equal(result.scope.role,"MANAGER");
  assert.match(calls[0].sql,/FROM intervenants i JOIN users u/);
  assert.match(calls[0].sql,/WHERE i\.tenant_id = \?/);
  assert.deepEqual(calls[0].params,["org-a",101,0]);
  assert.equal(calls[0].sql.includes("u.email"),false);
  assert.equal(calls[0].sql.includes("u.phone"),false);
});

test("global gerante role without active tenant membership is denied", async () => {
  const { env, calls } = fixture();
  const response = await directoryList(request("/api/clients"),env,"clients",manager,async()=>({tenantContext:null}));
  const result = await responseBody(response);
  assert.equal(response.status,403);
  assert.equal(result.error,"ORGANIZATION_ACCESS_REQUIRED");
  assert.equal(calls.length,0);
});

test("FINANCE membership cannot enumerate client or provider directories", async () => {
  const { env, calls } = fixture();
  const response = await directoryList(request("/api/clients"),env,"clients",manager,async()=>({
    tenantContext:{organization_id:"org-a",membership_role:"FINANCE"}
  }));
  const result = await responseBody(response);
  assert.equal(response.status,403);
  assert.equal(result.error,"ORGANIZATION_ACCESS_REQUIRED");
  assert.equal(calls.length,0);
});

test("ambiguous membership response is propagated without directory query", async () => {
  const { env, calls } = fixture();
  const response = await directoryList(request("/api/clients"),env,"clients",manager,async()=>({
    response:Response.json({ok:false,error:"ORGANIZATION_SELECTION_REQUIRED"},{status:409})
  }));
  const result = await responseBody(response);
  assert.equal(response.status,409);
  assert.equal(result.error,"ORGANIZATION_SELECTION_REQUIRED");
  assert.equal(calls.length,0);
});

test("directory pagination is bounded and tenant parameter is always first", async () => {
  const rows=Array.from({length:101},(_,i)=>({id:"provider-"+i}));
  const { env, calls } = fixture({ rows });
  const response = await directoryList(request("/api/intervenants?offset=20"),env,"intervenants",manager,tenantOwner);
  const result = await responseBody(response);
  assert.equal(response.status,200);
  assert.equal(result.items.length,100);
  assert.equal(result.pagination.has_more,true);
  assert.equal(result.pagination.next_offset,120);
  assert.deepEqual(calls[0].params,["org-a",101,20]);
});

test("invalid offset is rejected before directory rows are queried", async () => {
  const { env, calls } = fixture();
  const response = await directoryList(request("/api/clients?offset=-1"),env,"clients",manager,tenantOwner);
  const result = await responseBody(response);
  assert.equal(response.status,400);
  assert.equal(result.error,"INVALID_OFFSET");
  assert.equal(calls.length,0);
});

test("D1 failures fail closed instead of returning an empty directory", async () => {
  const { env } = fixture({ fail:true });
  const response = await directoryList(request("/api/clients"),env,"clients",manager,tenantOwner);
  const result = await responseBody(response);
  assert.equal(response.status,503);
  assert.equal(result.error,"DIRECTORY_READ_UNAVAILABLE");
});

test("unsupported directory kind is rejected", async () => {
  const { env, calls } = fixture();
  const response = await directoryList(request("/api/clients"),env,"payments",manager,tenantOwner);
  const result = await responseBody(response);
  assert.equal(response.status,400);
  assert.equal(result.error,"INVALID_DIRECTORY_KIND");
  assert.equal(calls.length,0);
});

test("unauthenticated callers are rejected before membership or directory reads", async () => {
  const { env, calls } = fixture();
  const response = await directoryList(request("/api/clients"),env,"clients",async()=>null,tenantOwner);
  const result = await responseBody(response);
  assert.equal(response.status,401);
  assert.equal(result.error,"UNAUTHENTICATED");
  assert.equal(calls.length,0);
});
