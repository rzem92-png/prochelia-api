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
 const hash=btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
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

test("idempotent retry returns the existing invitation without reissuing its token",async()=>{
 const statements=[];
 const idempotentDb={
  prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){
   if(sql.includes("FROM organizations o JOIN organization_memberships"))return {id:"org-1"};
   if(sql.includes("FROM organization_invitations WHERE organization_id=? AND idempotency_key=?"))return {id:"inv-existing",email_normalized:"member@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2099-01-01 00:00:00"};
   return null;
  }};},
  async batch(items){statements.push(...items);return [];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"MEMBER@example.test",role:"client",idempotency_key:"invite-key-001"})}),{DB:idempotentDb},{user:{id:"manager-1",email:"manager@example.test"}});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.invitation_id,"inv-existing");
 assert.equal(body.token,null);
 assert.equal(body.token_delivery,"TOKEN_WAS_RETURNED_ONLY_ONCE");
 assert.equal(statements.length,0);
});

test("idempotency key cannot be reused for a different invitation",async()=>{
 const idempotentDb={
  prepare(sql){return {bind(){return this;},async first(){
   if(sql.includes("FROM organizations o JOIN organization_memberships"))return {id:"org-1"};
   if(sql.includes("FROM organization_invitations WHERE organization_id=? AND idempotency_key=?"))return {id:"inv-existing",email_normalized:"someone-else@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2099-01-01 00:00:00"};
   return null;
  }};},
  async batch(){throw new Error("must not write");}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"member@example.test",role:"CLIENT",idempotency_key:"invite-key-001"})}),{DB:idempotentDb},{user:{id:"manager-1",email:"manager@example.test"}});
 assert.equal(response.status,409);
 assert.equal((await response.json()).error,"IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INPUT");
});

test("invitation acceptance activates only the matching invited membership",async()=>{
 const token="y".repeat(43),digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 let binary="";for(const byte of digest)binary+=String.fromCharCode(byte);
 const hash=btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
 const batches=[];
 const acceptDb={
  prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){
   if(sql.includes("FROM organization_invitations WHERE token_sha256"))return {id:"inv-valid",organization_id:"org-1",email_normalized:"member@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2099-01-01 00:00:00"};
   if(sql.includes("FROM users u JOIN clients"))return {id:"user-1"};
   if(sql.includes("FROM organization_memberships WHERE organization_id=? AND user_id=?"))return {id:"membership-1",role:"CLIENT",status:"invited"};
   return null;
  }};},
  async batch(items){batches.push(items.map(item=>({sql:item.sql,args:item.args})));return [{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),{DB:acceptDb},auth);
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{ok:true,status:"ACCEPTED",organization_id:"org-1",role:"CLIENT"});
 assert.equal(batches.length,1);
 assert.match(batches[0][0].sql,/status='active'/);
 assert.match(batches[0][1].sql,/status='ACCEPTED'/);
 assert.match(batches[0][1].sql,/AND changes\(\)=1/);
 assert.match(batches[0][2].sql,/'ACCEPTED','INVITEE_ACCEPTED'/);
 assert.match(batches[0][2].sql,/WHERE changes\(\)=1/);
});

test("invitation cannot be accepted by a different account email",async()=>{
 const token="z".repeat(43);
 const denyDb={prepare(sql){return {bind(){return this;},async first(){if(sql.includes("FROM organization_invitations WHERE token_sha256"))return {id:"inv-valid",organization_id:"org-1",email_normalized:"other@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2099-01-01 00:00:00"};return null;}};},async batch(){throw new Error("must not write");}};
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),{DB:denyDb},auth);
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,"INVALID_OR_EXPIRED_TOKEN");
});

test("only an active organization manager can revoke a pending invitation",async()=>{
 const batches=[];
 const revokeDb={
  prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){
   if(sql.includes("FROM organizations o JOIN organization_memberships"))return {id:"org-1"};
   if(sql.includes("FROM organization_invitations WHERE id=? AND organization_id=?"))return {id:"inv-1",status:"PENDING",email_normalized:"member@example.test",intended_role:"CLIENT"};
   return null;
  }};},
  async batch(items){batches.push(items.map(item=>({sql:item.sql,args:item.args})));return [{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations/inv-1/revoke",{method:"POST"}),{DB:revokeDb},{user:{id:"manager-1"}});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{ok:true,status:"REVOKED"});
 assert.equal(batches.length,1);
 assert.match(batches[0][0].sql,/status='REVOKED'/);
 assert.deepEqual(batches[0][0].args,["inv-1"]);
 assert.match(batches[0][1].sql,/'REVOKED','MANAGER_REVOKED'/);
 assert.match(batches[0][1].sql,/WHERE changes\(\)=1/);
 assert.match(batches[0][2].sql,/status='revoked'/);
 assert.deepEqual(batches[0][2].args,["org-1","member@example.test",batches[0][2].args[2]]);
 assert.match(batches[0][2].sql,/EXISTS \(SELECT 1 FROM organization_invitation_events WHERE id=\?\)/);
});

test("cross-organization invitation acceptance cannot activate another tenant membership",async()=>{
 const token="q".repeat(43);
 const denyDb={
  prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){
   if(sql.includes("FROM organization_invitations WHERE token_sha256"))return {id:"inv-other-org",organization_id:"org-other",email_normalized:"member@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2099-01-01 00:00:00"};
   if(sql.includes("FROM users u JOIN clients"))return {id:"user-1"};
   if(sql.includes("FROM organization_memberships WHERE organization_id=? AND user_id=?"))return null;
   return null;
  }};},
  async batch(){throw new Error("cross-tenant acceptance must not write");}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),{DB:denyDb},auth);
 assert.equal(response.status,403);
 assert.equal((await response.json()).error,"INVITED_MEMBERSHIP_REQUIRED");
});

test("revoked invitation tokens cannot be accepted and produce no writes",async()=>{
 const token="r".repeat(43);
 const denyDb={
  prepare(sql){return {bind(){return this;},async first(){
   if(sql.includes("FROM organization_invitations WHERE token_sha256"))return {id:"inv-revoked",organization_id:"org-1",email_normalized:"member@example.test",intended_role:"CLIENT",status:"REVOKED",expires_at:"2099-01-01 00:00:00"};
   return null;
  }};},
  async batch(){throw new Error("revoked invitation must not write");}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),{DB:denyDb},auth);
 assert.equal(response.status,400);
 assert.equal((await response.json()).error,"INVALID_OR_EXPIRED_TOKEN");
});

test("concurrent invitation acceptance that changes no row returns conflict",async()=>{
 const token="c".repeat(43),digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 let binary="";for(const byte of digest)binary+=String.fromCharCode(byte);
 const hash=btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
 const acceptDb={
  prepare(sql){return {bind(){return this;},async first(){
   if(sql.includes("FROM organization_invitations WHERE token_sha256"))return {id:"inv-race",organization_id:"org-1",email_normalized:"member@example.test",intended_role:"CLIENT",status:"PENDING",expires_at:"2099-01-01 00:00:00"};
   if(sql.includes("FROM users u JOIN clients"))return {id:"user-1"};
   if(sql.includes("FROM organization_memberships WHERE organization_id=? AND user_id=?"))return {id:"membership-1",role:"CLIENT",status:"invited"};
   return null;
  }};},
  async batch(){return [{meta:{changes:0}},{meta:{changes:0}},{meta:{changes:0}}];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/invitations/accept",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),{DB:acceptDb},auth);
 assert.equal(response.status,409);
 assert.equal((await response.json()).error,"INVITATION_ACCEPTANCE_CONFLICT");
});


test("concurrent invitation revocation that changes no row returns conflict",async()=>{
 const revokeDb={
  prepare(sql){return {bind(){return this;},async first(){
   if(sql.includes("FROM organizations o JOIN organization_memberships"))return {id:"org-1"};
   if(sql.includes("FROM organization_invitations WHERE id=? AND organization_id=?"))return {id:"inv-race-revoke",status:"PENDING",email_normalized:"member@example.test",intended_role:"CLIENT"};
   return null;
  }};},
  async batch(){return [{meta:{changes:0}},{meta:{changes:0}},{meta:{changes:0}}];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations/inv-race-revoke/revoke",{method:"POST"}),{DB:revokeDb},{user:{id:"manager-1"}});
 assert.equal(response.status,409);
 assert.equal((await response.json()).error,"INVITATION_REVOCATION_CONFLICT");
});


test("manager creates a pending invitation with a one-time token and audit batch",async()=>{
 const batches=[];
 const createDb={
  prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this;},async first(){
   if(sql.includes("FROM organizations o JOIN organization_memberships"))return {id:"org-1"};
   if(sql.includes("FROM organization_invitations WHERE organization_id=? AND idempotency_key=?"))return null;
   if(sql.includes("FROM users u JOIN clients"))return {id:"user-1"};
   if(sql.includes("FROM organization_memberships WHERE organization_id=? AND user_id=?"))return null;
   return null;
  }};},
  async batch(items){batches.push(items.map(item=>({sql:item.sql,args:item.args})));return [{meta:{changes:1}},{meta:{changes:1}},{meta:{changes:1}}];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"member@example.test",role:"CLIENT",idempotency_key:"invite-create-001"})}),{DB:createDb},{user:{id:"manager-1"}});
 const body=await response.json();
 assert.equal(response.status,201);
 assert.equal(body.status,"PENDING");
 assert.equal(typeof body.token,"string");
 assert.equal(body.token.length,43);
 assert.equal(body.token_delivery,"RETURNED_ONCE_PRIVATE_CHANNEL_REQUIRED");
 assert.equal(batches.length,1);
 assert.match(batches[0][0].sql,/ON CONFLICT\(organization_id,user_id\) DO NOTHING/);
 assert.match(batches[0][1].sql,/INSERT INTO organization_invitations/);
 assert.match(batches[0][2].sql,/'CREATED','MANAGER_CREATED'/);
});

test("invitation creation returns conflict when the D1 batch inserts no invitation",async()=>{
 const createDb={
  prepare(sql){return {bind(){return this;},async first(){
   if(sql.includes("FROM organizations o JOIN organization_memberships"))return {id:"org-1"};
   if(sql.includes("FROM organization_invitations WHERE organization_id=? AND idempotency_key=?"))return null;
   if(sql.includes("FROM users u JOIN clients"))return {id:"user-1"};
   if(sql.includes("FROM organization_memberships WHERE organization_id=? AND user_id=?"))return null;
   return null;
  }};},
  async batch(){return [{meta:{changes:1}},{meta:{changes:0}},{meta:{changes:0}}];}
 };
 const response=await handleOrganizationInvitationRoute(new Request("https://example.test/api/organizations/org-1/invitations",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"member@example.test",role:"CLIENT",idempotency_key:"invite-create-race-01"})}),{DB:createDb},{user:{id:"manager-1"}});
 assert.equal(response.status,409);
 assert.equal((await response.json()).error,"MEMBERSHIP_INVITATION_CONFLICT");
});
