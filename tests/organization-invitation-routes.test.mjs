import test from "node:test";
import assert from "node:assert/strict";
import { handleOrganizationInvitationRoute } from "../src/organization-invitation-routes.js";

const auth={user:{id:"user-1",email:"member@example.test",role:"client"}};
const db={prepare(sql){return {bind(){return this;},async first(){return null;}};}};

test("unrelated routes are not intercepted",async()=>{
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/health"),{DB:db},auth);
 assert.equal(response,null);
});

test("invitation routes fail closed without an authenticated session",async()=>{
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token:"x".repeat(43)})}),{DB:db},null);
 assert.equal(response.status,401);
 assert.equal((await response.json()).error,"AUTH_REQUIRED");
});

test("unknown and malformed invitation tokens are rejected",async()=>{
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token:"x".repeat(43)})}),{DB:db},auth);
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,"INVALID_OR_EXPIRED_TOKEN");
});

test("manager-only invitation creation rejects a non-manager",async()=>{
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"member@example.test",role:"CLIENT",idempotency_key:"invite-key-001"})}),{DB:db},auth);
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,"ORGANIZATION_MANAGER_REQUIRED");
});
