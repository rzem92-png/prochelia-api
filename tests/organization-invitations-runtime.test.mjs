import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash, randomUUID, webcrypto } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

class SQLiteD1Statement {
  constructor(database, sql) { this.database=database; this.sql=sql; this.values=[]; }
  bind(...values) { this.values=values; return this; }
  async first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return {results:this.database.prepare(this.sql).all(...this.values)}; }
  runSync() {
    const result=this.database.prepare(this.sql).run(...this.values);
    return {success:true,meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid||0)}};
  }
  async run() { return this.runSync(); }
}
class SQLiteD1 {
  constructor(database) { this.database=database; }
  prepare(sql) { return new SQLiteD1Statement(this.database,sql); }
  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results=statements.map(statement=>statement.runSync());
      this.database.exec("COMMIT");
      return results;
    } catch(error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

const digest = value => createHash("sha256").update(value).digest("base64url");
async function createDatabase() {
  const database=new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  const directory=new URL("../migrations-preview-canonical/",import.meta.url);
  const files=(await readdir(directory)).filter(name=>/^\d{4}_.+\.sql$/.test(name)).sort();
  assert.equal(files.length,36,"canonical Preview migrations 0000–0035");
  for(const file of files) database.exec(await readFile(new URL(file,directory),"utf8"));
  return database;
}

async function fixture() {
  const database=await createDatabase();
  const env={
    DB:new SQLiteD1(database),
    APP_ENV:"preview",
    BELYBUZ_CLIENT_ONBOARDING_ENABLED:"true",
    BELYBUZ_CLIENT_ONBOARDING_ENV:"preview"
  };
  const managerToken=randomUUID()+randomUUID();
  const otherManagerToken=randomUUID()+randomUUID();
  database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES(?,?,?,?,?,?, 'active')")
    .run("manager-a","gerante","manager-a@example.invalid","Manager","A","TEST_ONLY_NOT_AUTHENTICATABLE");
  database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES(?,?,?,?,?,?, 'active')")
    .run("manager-b","gerante","manager-b@example.invalid","Manager","B","TEST_ONLY_NOT_AUTHENTICATABLE");
  database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)")
    .run("session-manager-a","manager-a",digest(managerToken),"2099-01-01T00:00:00.000Z");
  database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)")
    .run("session-manager-b","manager-b",digest(otherManagerToken),"2099-01-01T00:00:00.000Z");
  return {database,env,managerToken,otherManagerToken};
}

async function call(env,{token,path,method="GET",body,organizationId,idempotencyKey}) {
  const headers=new Headers();
  if(token) headers.set("cookie","prochelia_session="+token);
  if(organizationId) headers.set("x-organization-id",organizationId);
  if(idempotencyKey) headers.set("idempotency-key",idempotencyKey);
  if(body!==undefined) headers.set("content-type","application/json");
  const response=await worker.fetch(new Request("https://api.example.test"+path,{
    method,headers,body:body===undefined?undefined:JSON.stringify(body)
  }),env);
  const payload=await response.json().catch(()=>({}));
  return {response,payload};
}

test("manager creates an organization atomically and idempotently; new members can see their organization",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const body={display_name:"BELYBUZ Test Org",legal_name:"BELYBUZ Test SAS",country_code:"FR"};
  const first=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body,idempotencyKey:"org-create-runtime-0001"});
  assert.equal(first.response.status,201);
  assert.equal(first.payload.organization.display_name,body.display_name);
  const organizationId=first.payload.organization.id;
  assert.equal(fx.database.prepare("SELECT role FROM organization_memberships WHERE organization_id=? AND user_id='manager-a'").get(organizationId).role,"OWNER");
  const replay=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body,idempotencyKey:"org-create-runtime-0001"});
  assert.equal(replay.response.status,200);
  assert.equal(replay.payload.organization.id,organizationId);
  const conflict=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{...body,display_name:"Changed"},idempotencyKey:"org-create-runtime-0001"});
  assert.equal(conflict.response.status,409);
  const noKey=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body});
  assert.equal(noKey.response.status,400);
  const mine=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/mine"});
  assert.ok(mine.payload.organizations.some(item=>item.id===organizationId&&item.role==="OWNER"));
});

test("manager invitation is tenant-scoped, one-time, hashed at rest, and revocable",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const orgA=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Org A",country_code:"FR"},idempotencyKey:"org-create-runtime-0002"});
  const orgB=await call(fx.env,{token:fx.otherManagerToken,path:"/api/organizations",method:"POST",body:{display_name:"Org B",country_code:"FR"},idempotencyKey:"org-create-runtime-0003"});
  const idA=orgA.payload.organization.id,idB=orgB.payload.organization.id;
  const created=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:idA,idempotencyKey:"invite-runtime-0001",body:{email:"client@example.invalid",role:"CLIENT"}});
  assert.equal(created.response.status,201);
  assert.equal(created.response.headers.get("cache-control"),"no-store");
  assert.equal(created.response.headers.get("referrer-policy"),"no-referrer");
  assert.equal(created.response.headers.get("x-content-type-options"),"nosniff");
  assert.match(created.payload.invite_token,/^[A-Za-z0-9_-]{43}$/);
  const replay=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:idA,idempotencyKey:"invite-runtime-0001",body:{email:"client@example.invalid",role:"CLIENT"}});
  assert.equal(replay.response.status,409);
  assert.equal(replay.payload.error,"IDEMPOTENCY_KEY_ALREADY_USED");
  assert.equal(replay.payload.invitation_id,created.payload.invitation.id);
  assert.equal("invite_token" in replay.payload,false);
  const keyConflict=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:idA,idempotencyKey:"invite-runtime-0001",body:{email:"different@example.invalid",role:"CLIENT"}});
  assert.equal(keyConflict.response.status,409);
  assert.equal(keyConflict.payload.error,"IDEMPOTENCY_KEY_CONFLICT");
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitations WHERE organization_id=? AND idempotency_key=?").get(idA,"invite-runtime-0001").n,1);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitation_events WHERE invitation_id=? AND event_type='CREATED'").get(created.payload.invitation.id).n,1);
  const token=created.payload.invite_token;
  const row=fx.database.prepare("SELECT token_sha256,status FROM organization_invitations WHERE id=?").get(created.payload.invitation.id);
  assert.equal(row.token_sha256,digest(token));
  assert.notEqual(row.token_sha256,token);
  const listed=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",organizationId:idA});
  assert.equal(listed.response.status,200);
  assert.equal(listed.payload.invitations[0].email,"client@example.invalid");
  assert.equal("invite_token" in listed.payload.invitations[0],false);
  const crossTenant=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:idB,idempotencyKey:"invite-runtime-0002",body:{email:"other@example.invalid",role:"CLIENT"}});
  assert.equal(crossTenant.response.status,403);
  const missingKey=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:idA,body:{email:"no-key@example.invalid",role:"CLIENT"}});
  assert.equal(missingKey.response.status,400);
  assert.equal(missingKey.payload.error,"IDEMPOTENCY_KEY_REQUIRED");
  const invalidRole=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:idA,idempotencyKey:"invite-runtime-0003",body:{email:"owner@example.invalid",role:"OWNER"}});
  assert.equal(invalidRole.response.status,400);
  const revoked=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations/"+created.payload.invitation.id+"/revoke",method:"POST",organizationId:idA,body:{}});
  assert.equal(revoked.response.status,200);
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(created.payload.invitation.id).status,"REVOKED");
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitation_events WHERE invitation_id=? AND event_type='REVOKED'").get(created.payload.invitation.id).n,1);
});

test("expired invitations are terminally recorded and can be replaced for the same email",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Expired Invite Org",country_code:"FR"},idempotencyKey:"org-create-expired-0001"});
  const organizationId=org.payload.organization.id;
  const first=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-expired-first-01",body:{email:"expired@example.invalid",role:"CLIENT"}});
  assert.equal(first.response.status,201);
  // Simulate the passage of 72 hours in the isolated SQLite fixture; production keeps expiry immutable.
  fx.database.exec("DROP TRIGGER trg_org_invitation_identity_immutable");
  fx.database.prepare("UPDATE organization_invitations SET expires_at='2000-01-01T00:00:00.000Z' WHERE id=?").run(first.payload.invitation.id);
  const replacement=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-expired-second-01",body:{email:"expired@example.invalid",role:"CLIENT"}});
  assert.equal(replacement.response.status,201,JSON.stringify(replacement.payload));
  assert.notEqual(replacement.payload.invitation.id,first.payload.invitation.id);
  const expired=fx.database.prepare("SELECT status,revoked_at FROM organization_invitations WHERE id=?").get(first.payload.invitation.id);
  assert.equal(expired.status,"EXPIRED");
  assert.ok(expired.revoked_at);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitation_events WHERE invitation_id=? AND event_type='EXPIRED' AND actor_user_id IS NULL").get(first.payload.invitation.id).n,1);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitations WHERE organization_id=? AND email_normalized='expired@example.invalid' AND status='PENDING'").get(organizationId).n,1);
});

test("new client and provider invitations create active tenant membership and pending provider verification",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Org Onboarding",country_code:"FR"},idempotencyKey:"org-create-runtime-0004"});
  const organizationId=org.payload.organization.id;
  for(const [role,email,expectedUserRole,resourceType] of [
    ["CLIENT","client-new@example.invalid","client","client"],
    ["PROVIDER","provider-new@example.invalid","intervenant","intervenant"]
  ]){
    const created=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-"+role+"-runtime-01",body:{email,role}});
    assert.equal(created.response.status,201);
    const accepted=await call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:{
      invite_token:created.payload.invite_token,adult_confirmed:true,first_name:"New",last_name:role,
      password:"StrongPassword!123"
    }});
    assert.equal(accepted.response.status,201,JSON.stringify({error:accepted.payload.error,version:accepted.payload.version}));
    assert.equal(accepted.payload.user.role,expectedUserRole);
    assert.equal(accepted.payload.organization.id,organizationId);
    if(role==="CLIENT"){
      const memberOrganizations=await call(fx.env,{token:accepted.response.headers.get("set-cookie")?.match(/prochelia_session=([^;]+)/)?.[1],path:"/api/organizations/mine"});
      assert.ok(memberOrganizations.payload.organizations.some(item=>item.id===organizationId&&item.role==="CLIENT"));
    }
    const user=fx.database.prepare("SELECT id,status FROM users WHERE lower(email)=?").get(email);
    assert.equal(user.status,"active");
    const membership=fx.database.prepare("SELECT role,status FROM organization_memberships WHERE organization_id=? AND user_id=?").get(organizationId,user.id);
    assert.equal(membership.role,role);
    assert.equal(membership.status,"active");
    const link=fx.database.prepare("SELECT resource_type,status FROM organization_resource_links WHERE organization_id=? AND resource_type=?").get(organizationId,resourceType);
    assert.equal(link.status,"active");
    if(role==="PROVIDER"){
      assert.equal(fx.database.prepare("SELECT validation_status FROM intervenants WHERE user_id=?").get(user.id).validation_status,"pending");
    }
    const replay=await call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:{invite_token:created.payload.invite_token,adult_confirmed:true}});
    assert.equal(replay.response.status,404);
  }
});

test("concurrent invitation acceptance is single-use and creates exactly one account and membership",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Concurrent Acceptance Org",country_code:"FR"},idempotencyKey:"org-create-concurrent-0001"});
  const organizationId=org.payload.organization.id;
  const created=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-concurrent-0001",body:{email:"concurrent@example.invalid",role:"CLIENT"}});
  assert.equal(created.response.status,201);
  const acceptanceBody={
    invite_token:created.payload.invite_token,
    adult_confirmed:true,
    first_name:"Concurrent",
    last_name:"Invitee",
    password:"StrongPassword!123"
  };
  const attempts=await Promise.all([
    call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:acceptanceBody}),
    call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:acceptanceBody})
  ]);
  const statuses=attempts.map(item=>item.response.status);
  assert.equal(statuses.filter(status=>status===201).length,1,JSON.stringify(statuses));
  assert.ok(statuses.every(status=>status===201||status===404||status===409),JSON.stringify(statuses));
  const invitation=fx.database.prepare("SELECT status,accepted_user_id FROM organization_invitations WHERE id=?").get(created.payload.invitation.id);
  assert.equal(invitation.status,"ACCEPTED");
  assert.ok(invitation.accepted_user_id);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email)='concurrent@example.invalid'").get().n,1);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_memberships WHERE organization_id=? AND user_id=? AND status='active'").get(organizationId,invitation.accepted_user_id).n,1);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitation_events WHERE invitation_id=? AND event_type='ACCEPTED'").get(created.payload.invitation.id).n,1);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id=?").get(invitation.accepted_user_id).n,1);
});

test("existing invited accounts must authenticate as the invited email and confirm adulthood",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Existing Account Org",country_code:"FR"},idempotencyKey:"org-create-runtime-0005"});
  const organizationId=org.payload.organization.id;
  const created=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-existing-runtime-01",body:{email:"existing@example.invalid",role:"CLIENT"}});
  assert.equal(created.response.status,201);
  const token=randomUUID()+randomUUID();
  fx.database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES('existing-user','client','existing@example.invalid','Existing','User','TEST_ONLY_NOT_AUTHENTICATABLE','active')").run();
  fx.database.prepare("INSERT INTO clients(id,user_id,tenant_id) VALUES('existing-client-profile','existing-user',NULL)").run();
  fx.database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('existing-session','existing-user',?,?)").run(digest(token),"2099-01-01T00:00:00.000Z");
  const accepted=await call(fx.env,{token,path:"/api/auth/invitations/accept",method:"POST",body:{invite_token:created.payload.invite_token,adult_confirmed:true}});
  assert.equal(accepted.response.status,200);
  assert.equal(accepted.payload.user.id,"existing-user");
  assert.equal(accepted.payload.organization.id,organizationId);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM clients WHERE user_id='existing-user'").get().n,1);
  assert.equal(fx.database.prepare("SELECT tenant_id FROM clients WHERE user_id='existing-user'").get().tenant_id,organizationId,
    "legacy existing-account profile with NULL tenant_id must be attached to the invited organization");
  const wrongInvite=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-wrong-account-01",body:{email:"someone-else@example.invalid",role:"CLIENT"}});
  assert.equal(wrongInvite.response.status,201);
  const wrongAccount=await call(fx.env,{token:fx.otherManagerToken,path:"/api/auth/invitations/accept",method:"POST",body:{invite_token:wrongInvite.payload.invite_token,adult_confirmed:true}});
  assert.equal(wrongAccount.response.status,403);
});


test("existing provider account with a legacy NULL tenant profile is attached to the invited organization",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Existing Provider Org",country_code:"FR"},idempotencyKey:"org-existing-provider-0001"});
  const organizationId=org.payload.organization.id;
  const invitation=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-existing-provider-01",body:{email:"existing-provider@example.invalid",role:"PROVIDER"}});
  assert.equal(invitation.response.status,201);
  const token=randomUUID()+randomUUID();
  fx.database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES('existing-provider-user','intervenant','existing-provider@example.invalid','Existing','Provider','TEST_ONLY_NOT_AUTHENTICATABLE','active')").run();
  fx.database.prepare("INSERT INTO intervenants(id,user_id,tenant_id,validation_status) VALUES('existing-provider-profile','existing-provider-user',NULL,'pending')").run();
  fx.database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('existing-provider-session','existing-provider-user',?,?)").run(digest(token),"2099-01-01T00:00:00.000Z");
  const accepted=await call(fx.env,{token,path:"/api/auth/invitations/accept",method:"POST",body:{invite_token:invitation.payload.invite_token,adult_confirmed:true}});
  assert.equal(accepted.response.status,200,JSON.stringify(accepted.payload));
  assert.equal(fx.database.prepare("SELECT tenant_id FROM intervenants WHERE user_id='existing-provider-user'").get().tenant_id,organizationId);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_memberships WHERE organization_id=? AND user_id='existing-provider-user' AND role='PROVIDER' AND status='active'").get(organizationId).n,1);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_resource_links WHERE organization_id=? AND resource_type='intervenant' AND resource_id='existing-provider-profile' AND status='active'").get(organizationId).n,1);
});

test("existing account profile already linked to another tenant cannot accept a foreign organization invitation",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const orgA=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Invitation Target Org",country_code:"FR"},idempotencyKey:"org-cross-tenant-target-01"});
  const orgB=await call(fx.env,{token:fx.otherManagerToken,path:"/api/organizations",method:"POST",body:{display_name:"Existing Profile Org",country_code:"FR"},idempotencyKey:"org-cross-tenant-existing-01"});
  const targetId=orgA.payload.organization.id, existingTenantId=orgB.payload.organization.id;
  const invitation=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId:targetId,idempotencyKey:"invite-cross-tenant-profile-01",body:{email:"cross-tenant-existing@example.invalid",role:"CLIENT"}});
  assert.equal(invitation.response.status,201);
  const token=randomUUID()+randomUUID();
  fx.database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES('cross-tenant-existing-user','client','cross-tenant-existing@example.invalid','Existing','Tenant','TEST_ONLY_NOT_AUTHENTICATABLE','active')").run();
  fx.database.prepare("INSERT INTO clients(id,user_id,tenant_id) VALUES('cross-tenant-existing-profile','cross-tenant-existing-user',?)").run(existingTenantId);
  fx.database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('cross-tenant-existing-session','cross-tenant-existing-user',?,?)").run(digest(token),"2099-01-01T00:00:00.000Z");
  const accepted=await call(fx.env,{token,path:"/api/auth/invitations/accept",method:"POST",body:{invite_token:invitation.payload.invite_token,adult_confirmed:true}});
  assert.equal(accepted.response.status,409);
  assert.equal(accepted.payload.error,"PROFILE_ALREADY_LINKED_TO_ANOTHER_ORGANIZATION");
  assert.equal(fx.database.prepare("SELECT tenant_id FROM clients WHERE user_id='cross-tenant-existing-user'").get().tenant_id,existingTenantId);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_memberships WHERE organization_id=? AND user_id='cross-tenant-existing-user'").get(targetId).n,0);
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(invitation.payload.invitation.id).status,"PENDING");
});

test("invitation list and revoke are restricted to OWNER and MANAGER memberships",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"RBAC Org",country_code:"FR"},idempotencyKey:"org-create-rbac-0001"});
  const organizationId=org.payload.organization.id;
  const invitation=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-rbac-0001",body:{email:"rbac@example.invalid",role:"CLIENT"}});
  assert.equal(invitation.response.status,201);
  const memberToken=randomUUID()+randomUUID();
  fx.database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES('ordinary-member','client','member@example.invalid','Ordinary','Member','TEST_ONLY_NOT_AUTHENTICATABLE','active')").run();
  fx.database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES('session-member','ordinary-member',?,?)").run(digest(memberToken),"2099-01-01T00:00:00.000Z");
  fx.database.prepare("INSERT INTO organization_memberships(id,organization_id,user_id,role,status,invited_by_user_id,activated_at) VALUES('member-link',?,'ordinary-member','CLIENT','active','manager-a',CURRENT_TIMESTAMP)").run(organizationId);
  const listed=await call(fx.env,{token:memberToken,path:"/api/organizations/invitations",organizationId});
  assert.equal(listed.response.status,403);
  const revoked=await call(fx.env,{token:memberToken,path:"/api/organizations/invitations/"+invitation.payload.invitation.id+"/revoke",method:"POST",organizationId,body:{}});
  assert.equal(revoked.response.status,403);
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(invitation.payload.invitation.id).status,"PENDING");
});

test("acceptance refuses an invitation after its manager is revoked and creates no orphan account",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Revoked Manager Org",country_code:"FR"},idempotencyKey:"org-create-revoke-0001"});
  const organizationId=org.payload.organization.id;
  const invitation=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-revoke-manager-01",body:{email:"revoked-manager@example.invalid",role:"CLIENT"}});
  assert.equal(invitation.response.status,201);
  fx.database.prepare("UPDATE organization_memberships SET status='revoked',revoked_at=CURRENT_TIMESTAMP WHERE organization_id=? AND user_id='manager-a'").run(organizationId);
  const accepted=await call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:{invite_token:invitation.payload.invite_token,adult_confirmed:true,first_name:"Should",last_name:"Rollback",password:"StrongPassword!123"}});
  assert.equal(accepted.response.status,404);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM users WHERE email='revoked-manager@example.invalid'").get().n,0);
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(invitation.payload.invitation.id).status,"PENDING");
});

test("onboarding stays closed outside Preview or without explicit feature flags",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const body={display_name:"Closed",country_code:"FR"};
  const disabled={...fx.env,BELYBUZ_CLIENT_ONBOARDING_ENABLED:"false"};
  const response=await call(disabled,{token:fx.managerToken,path:"/api/organizations",method:"POST",body,idempotencyKey:"org-create-runtime-closed"});
  assert.equal(response.response.status,503);
  const production={...fx.env,APP_ENV:"production"};
  const prod=await call(production,{token:fx.managerToken,path:"/api/organizations",method:"POST",body,idempotencyKey:"org-create-runtime-prod"});
  assert.equal(prod.response.status,503);
});

test("unimplemented invitation preview endpoint remains closed instead of dispatching a missing handler",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const response=await call(fx.env,{path:"/api/auth/invitations/preview"});
  assert.equal(response.response.status,404);
  assert.equal(response.payload.error,"NOT_FOUND");
});

test("revoked invitation cannot be accepted and creates no account or membership",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Revoked Acceptance Org",country_code:"FR"},idempotencyKey:"org-create-revoked-accept-01"});
  assert.equal(org.response.status,201);
  const organizationId=org.payload.organization.id;
  const created=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-revoked-accept-01",body:{email:"revoked-accept@example.invalid",role:"CLIENT"}});
  assert.equal(created.response.status,201);
  const revoked=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations/"+created.payload.invitation.id+"/revoke",method:"POST",organizationId,body:{}});
  assert.equal(revoked.response.status,200);
  const accepted=await call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:{
    invite_token:created.payload.invite_token,adult_confirmed:true,first_name:"Revoked",last_name:"Invite",
    password:"StrongPassword!123"
  }});
  assert.equal(accepted.response.status,404);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email)='revoked-accept@example.invalid'").get().n,0);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_memberships WHERE organization_id=? AND role='CLIENT'").get(organizationId).n,0);
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(created.payload.invitation.id).status,"REVOKED");
});

test("expired invitation cannot be accepted and creates no account or membership",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Expired Acceptance Org",country_code:"FR"},idempotencyKey:"org-create-expired-accept-01"});
  assert.equal(org.response.status,201);
  const organizationId=org.payload.organization.id;
  const created=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-expired-accept-01",body:{email:"expired-accept@example.invalid",role:"CLIENT"}});
  assert.equal(created.response.status,201);
  // Simulate expiry in the isolated SQLite fixture; production keeps invitation identity immutable.
  fx.database.exec("DROP TRIGGER trg_org_invitation_identity_immutable");
  fx.database.prepare("UPDATE organization_invitations SET expires_at='2000-01-01T00:00:00.000Z' WHERE id=?").run(created.payload.invitation.id);
  const accepted=await call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:{
    invite_token:created.payload.invite_token,adult_confirmed:true,first_name:"Expired",last_name:"Invite",
    password:"StrongPassword!123"
  }});
  assert.equal(accepted.response.status,404);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email)='expired-accept@example.invalid'").get().n,0);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_memberships WHERE organization_id=? AND role='CLIENT'").get(organizationId).n,0);
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(created.payload.invitation.id).status,"PENDING");
});

test("adult confirmation is mandatory and a refused confirmation leaves the invitation pending",async t=>{
  const fx=await fixture(); t.after(()=>fx.database.close());
  const org=await call(fx.env,{token:fx.managerToken,path:"/api/organizations",method:"POST",body:{display_name:"Adult Confirmation Guard Org",country_code:"FR"},idempotencyKey:"org-adult-confirm-0001"});
  assert.equal(org.response.status,201);
  const organizationId=org.payload.organization.id;
  const invitation=await call(fx.env,{token:fx.managerToken,path:"/api/organizations/invitations",method:"POST",organizationId,idempotencyKey:"invite-adult-confirm-0001",body:{email:"adult-guard@example.invalid",role:"CLIENT"}});
  assert.equal(invitation.response.status,201);
  const rejected=await call(fx.env,{path:"/api/auth/invitations/accept",method:"POST",body:{
    invite_token:invitation.payload.invite_token,adult_confirmed:false,
    first_name:"Not",last_name:"Confirmed",password:"StrongPassword!123"
  }});
  assert.equal(rejected.response.status,400);
  assert.equal(rejected.payload.error,"INVALID_INVITATION_ACCEPTANCE");
  assert.equal(fx.database.prepare("SELECT status FROM organization_invitations WHERE id=?").get(invitation.payload.invitation.id).status,"PENDING");
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email)='adult-guard@example.invalid'").get().n,0);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_memberships WHERE organization_id=? AND role='CLIENT'").get(organizationId).n,0);
  assert.equal(fx.database.prepare("SELECT COUNT(*) AS n FROM organization_invitation_events WHERE invitation_id=? AND event_type='ACCEPTED'").get(invitation.payload.invitation.id).n,0);
});
