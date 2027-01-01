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

test("expired invitations are terminally recorded with an audit event",async()=>{
 const token="x".repeat(43);
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 let binary="";for(const byte of digest)binary+=String.fromCharCode(byte);
 const hash=btoa(binary).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/g,"");
 const statements=[];
 const expiredDb={
  prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){if(sql.includes("FROM organization_invitations WHERE token_sha256"))return {id:"inv-expired",organization_id:"org-1",email_normalized:"member@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2000-01-01 00:00:00"};return null;}};},
  async batch(items){statements.push(...items.map(item=>({sql:item.sql,args:item.args})));return [];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),{DB:expiredDb},auth);
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,"INVALID_OR_EXPIRED_TOKEN");
 assert.equal(statements.length,2);
 assert.match(statements[0].sql,/status='EXPIRED'/);
 assert.match(statements[1].sql,/'EXPIRED','TOKEN_EXPIRED'/);
 assert.equal(statements[1].args[3],undefined);
});
