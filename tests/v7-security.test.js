import test from "node:test";
import assert from "node:assert/strict";
import { handleV7Route } from "../src/v7-routes.js";
import { directoryList } from "../src/index.js";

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


test("directory listing rejects anonymous callers and requires a verified tenant before reading resources", async () => {
  const requests=[];
  const env={DB:{prepare(sql){requests.push(sql);return {bind(){return this;},async first(){return null;},async all(){return {results:[]};}};}}};
  const unauth=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>null);
  assert.equal(unauth.status,401);
  const noTenant=await directoryList(new Request("https://example.test/api/clients"),env,"clients",async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(noTenant.status,400);
  assert.equal((await noTenant.json()).error,"ORGANIZATION_CONTEXT_REQUIRED");
  assert.equal(requests.length,0);
});

test("directory reads are bound to active organization membership and explicit resource links", async () => {
  const calls=[];
  const env={DB:{prepare(sql){const call={sql,args:[]};calls.push(call);return {bind(...args){call.args=args;return this;},async first(){return {membership_id:"m-1",organization_id:"org-A",user_id:"manager-1",organization_role:"MANAGER",organization_status:"active",membership_status:"active"};},async all(){return {results:[{id:"client-A",user_id:"user-A"}]};}};}}};
  const request=new Request("https://example.test/api/clients",{headers:{"x-belybuz-organization-id":"org-A"}});
  const response=await directoryList(request,env,"clients",async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.items[0].id,"client-A");
  assert.equal(calls.length,2);
  assert.match(calls[0].sql,/om\.status = 'active'/);
  assert.deepEqual(calls[0].args,["manager-1","org-A"]);
  assert.match(calls[1].sql,/organization_resource_links/);
  assert.match(calls[1].sql,/l\.organization_id = \?/);
  assert.match(calls[1].sql,/l\.status = 'active'/);
  assert.match(calls[1].sql,/EXISTS \([\s\S]*organization_memberships om/);
  assert.match(calls[1].sql,/om\.status = 'active'/);
  assert.match(calls[1].sql,/o\.status = 'active'/);
  assert.deepEqual(calls[1].args,["org-A","manager-1","org-A","MANAGER",101,0]);
});


test("directory resource query rechecks active membership so revocation between checks returns no rows", async () => {
  const calls=[];
  const env={DB:{prepare(sql){const call={sql,args:[]};calls.push(call);return {bind(...args){call.args=args;return this;},async first(){return {membership_id:"m-1",organization_id:"org-A",user_id:"manager-1",organization_role:"MANAGER",organization_status:"active",membership_status:"active"};},async all(){return {results:[]};}};}}};
  const request=new Request("https://example.test/api/clients",{headers:{"x-belybuz-organization-id":"org-A"}});
  const response=await directoryList(request,env,"clients",async()=>({user:{id:"manager-1",role:"gerante"}}));
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).items,[]);
  assert.match(calls[1].sql,/EXISTS \([\s\S]*organization_memberships om/);
  assert.deepEqual(calls[1].args,["org-A","manager-1","org-A","MANAGER",101,0]);
});

test("directory read rejects cross-tenant membership and does not query resource rows", async () => {
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async first(){return null;},async all(){throw new Error("resource query must not run");}};}}};
  const request=new Request("https://example.test/api/intervenants",{headers:{"x-belybuz-organization-id":"org-B"}});
  const response=await directoryList(request,env,"intervenants",async()=>({user:{id:"manager-A",role:"gerante"}}));
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,"ORGANIZATION_MEMBERSHIP_REQUIRED");
  assert.equal(statements.length,1);
});
