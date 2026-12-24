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
const tokenHash=token=>createHash("sha256").update(token).digest("base64url");

async function createDatabase() {
  const database=new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  const directory=new URL("../migrations-preview-canonical/",import.meta.url);
  const files=(await readdir(directory)).filter(name=>/^\d{4}_.+\.sql$/.test(name)).sort();
  assert.equal(files.length,28,"canonical Preview migrations 0000–0027");
  for(const file of files) database.exec(await readFile(new URL(file,directory),"utf8"));
  return database;
}

test("authenticated Worker Home Services journey uses SQLite constraints and isolates two organizations",async t=>{
  const database=await createDatabase();
  t.after(()=>database.close());
  const env={DB:new SQLiteD1(database),APP_ENV:"preview",BELYBUZ_HOME_SERVICES_ENABLED:"true"};
  const actors={
    managerA:{id:"manager-a",role:"gerante",email:"manager-a@example.invalid",org:"org-a",membership:"MANAGER"},
    clientA:{id:"client-a",role:"client",email:"client-a@example.invalid",org:"org-a",membership:"CLIENT"},
    providerA:{id:"provider-a",role:"intervenant",email:"provider-a@example.invalid",org:"org-a",membership:"PROVIDER"},
    managerB:{id:"manager-b",role:"gerante",email:"manager-b@example.invalid",org:"org-b",membership:"MANAGER"},
    clientB:{id:"client-b",role:"client",email:"client-b@example.invalid",org:"org-b",membership:"CLIENT"}
  };
  const tokens={};
  for(const actor of Object.values(actors)){
    database.prepare("INSERT INTO users(id,role,email,first_name,last_name,password_hash,status) VALUES(?,?,?,?,?,?, 'active')")
      .run(actor.id,actor.role,actor.email,actor.id,"Test","TEST_ONLY_NOT_AUTHENTICATABLE");
    tokens[actor.id]=randomUUID()+randomUUID();
  }
  database.prepare("INSERT INTO organizations(id,legal_name,display_name,country_code,status,created_by_user_id) VALUES('org-a','Org A SAS','Org A','FR','active','manager-a'),('org-b','Org B SAS','Org B','FR','active','manager-b')").run();
  for(const actor of Object.values(actors)){
    database.prepare("INSERT INTO organization_memberships(id,organization_id,user_id,role,status) VALUES(?,?,?,?,'active')")
      .run("membership-"+actor.id,actor.org,actor.id,actor.membership);
    database.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)")
      .run("session-"+actor.id,actor.id,tokenHash(tokens[actor.id]),"2099-01-01T00:00:00.000Z");
  }

  async function call(actorKey,org,path,method="GET",body,extra={}){
    const actor=actors[actorKey],headers=new Headers({cookie:"prochelia_session="+tokens[actor.id],"x-organization-id":org,...extra});
    if(body!==undefined) headers.set("content-type","application/json");
    const response=await worker.fetch(new Request("https://api.example.test"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env);
    return {response,payload:await response.json()};
  }

  const status=await call("clientA","org-a","/api/home-services/status");
  assert.equal(status.response.status,200);
  assert.equal(status.payload.enabled,true);
  assert.equal(status.payload.environment,"PREVIEW");
  assert.equal(status.payload.capabilities.payments,false);

  const createdA=await call("clientA","org-a","/api/home-services/requests","POST",{
    service_code:"HOME_CLEAN",urgency:"NORMAL",
    requested_start_at:"2099-01-10T09:00:00.000Z",requested_end_at:"2099-01-10T12:00:00.000Z"
  },{"Idempotency-Key":"runtime-request-a-0001"});
  assert.equal(createdA.response.status,201);
  const requestId=createdA.payload.request.id;

  const replay=await call("clientA","org-a","/api/home-services/requests","POST",{
    service_code:"HOME_CLEAN",urgency:"NORMAL",
    requested_start_at:"2099-01-10T09:00:00.000Z",requested_end_at:"2099-01-10T12:00:00.000Z"
  },{"Idempotency-Key":"runtime-request-a-0001"});
  assert.equal(replay.response.status,200);
  assert.equal(replay.payload.idempotent_replay,true);
  assert.equal(replay.payload.request.id,requestId);

  const concurrentBody={service_code:"HOME_CLEAN",urgency:"NORMAL"};
  const concurrent=await Promise.all([
    call("clientA","org-a","/api/home-services/requests","POST",concurrentBody,{"Idempotency-Key":"runtime-request-concurrent-0001"}),
    call("clientA","org-a","/api/home-services/requests","POST",concurrentBody,{"Idempotency-Key":"runtime-request-concurrent-0001"})
  ]);
  assert.deepEqual(concurrent.map(x=>x.response.status).sort(),[200,201]);
  assert.equal(concurrent[0].payload.request.id,concurrent[1].payload.request.id);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_requests WHERE organization_id='org-a' AND client_user_id='client-a' AND idempotency_key='runtime-request-concurrent-0001'").get().n),1);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND request_id=? AND event_type='REQUEST_SUBMITTED'").get(concurrent[0].payload.request.id).n),1);

  const createdB=await call("clientB","org-b","/api/home-services/requests","POST",{service_code:"HOME_GARDEN",urgency:"LOW"},{"Idempotency-Key":"runtime-request-b-0001"});
  assert.equal(createdB.response.status,201);
  const requestBId=createdB.payload.request.id;
  assert.notEqual(requestBId,requestId);

  const forgedOrg=await call("clientA","org-b","/api/home-services/requests");
  assert.equal(forgedOrg.response.status,403);
  assert.equal(forgedOrg.payload.error,"ORGANIZATION_ACCESS_DENIED");
  const forgedQuote=await call("clientB","org-b","/api/home-services/requests/"+requestId+"/quotes");
  assert.equal(forgedQuote.response.status,403);
  assert.equal(forgedQuote.payload.error,"REQUEST_ACCESS_DENIED");
  const orgBRequests=await call("managerB","org-b","/api/home-services/requests");
  assert.equal(orgBRequests.response.status,200);
  assert.deepEqual(orgBRequests.payload.items.map(x=>x.id),[requestBId]);

  const safety=await call("managerA","org-a","/api/home-services/requests/"+requestId+"/safety-review","POST",{outcome:"CLEARED"});
  assert.equal(safety.response.status,200);
  assert.equal(safety.payload.status,"QUALIFYING");
  const quote=await call("managerA","org-a","/api/home-services/requests/"+requestId+"/quotes","POST",{
    total_amount_minor:12500,provider_amount_minor:10000,platform_fee_minor:2500,valid_until:"2099-01-01T00:00:00.000Z"
  });
  assert.equal(quote.response.status,201);
  const quoteId=quote.payload.quote.id;
  const acceptedQuoteRace=await Promise.all([
    call("clientA","org-a","/api/home-services/quotes/"+quoteId+"/accept","POST",{}),
    call("clientA","org-a","/api/home-services/quotes/"+quoteId+"/accept","POST",{})
  ]);
  assert.deepEqual(acceptedQuoteRace.map(x=>x.response.status).sort(),[200,409]);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND event_type='QUOTE_ACCEPTED' AND json_extract(metadata_json,'$.quote_id')=?").get(quoteId).n),1);

  for(const [type,scope,outcome,key] of [
    ["SKILL","HOME_CLEAN","PASS","private/checks/skill"],
    ["INSURANCE","*","PASS","private/checks/insurance"],
    ["IDENTITY","*","PASS","private/checks/identity"],
    ["RIGHT_TO_WORK","*","NOT_APPLICABLE",null]
  ]){
    const result=await call("managerA","org-a","/api/home-services/providers/provider-a/checks","POST",{
      check_type:type,scope_code:scope,outcome,checked_at:"2026-01-01T00:00:00.000Z",expires_at:"2099-01-01T00:00:00.000Z",evidence_object_key:key
    });
    assert.equal(result.response.status,201,type);
  }
  const providerHistory=await call("managerA","org-a","/api/home-services/providers/provider-a/checks");
  assert.equal(providerHistory.response.status,200);
  assert.equal(providerHistory.payload.items.length,4);
  assert.equal(providerHistory.payload.items.every(x=>!("evidence_object_key" in x)),true);

  const assignment=await call("managerA","org-a","/api/home-services/requests/"+requestId+"/assignments","POST",{provider_user_id:"provider-a",quote_id:quoteId});
  assert.equal(assignment.response.status,201);
  const assignmentId=assignment.payload.assignment.id;
  const inbox=await call("providerA","org-a","/api/home-services/providers/me/assignments");
  assert.equal(inbox.response.status,200);
  assert.equal(inbox.payload.items.length,1);
  assert.equal(inbox.payload.items[0].id,assignmentId);
  assert.equal(inbox.payload.items[0].provider_amount_minor,10000);

  const acceptedAssignmentRace=await Promise.all([
    call("providerA","org-a","/api/home-services/assignments/"+assignmentId+"/respond","POST",{decision:"ACCEPT"}),
    call("providerA","org-a","/api/home-services/assignments/"+assignmentId+"/respond","POST",{decision:"ACCEPT"})
  ]);
  assert.deepEqual(acceptedAssignmentRace.map(x=>x.response.status).sort(),[200,409]);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND event_type='PROVIDER_ASSIGNMENT_ACCEPTED' AND json_extract(metadata_json,'$.assignment_id')=?").get(assignmentId).n),1);
  const clientAssignments=await call("clientA","org-a","/api/home-services/requests/"+requestId+"/assignments");
  assert.equal(clientAssignments.response.status,200);
  assert.equal(clientAssignments.payload.items.length,1);

  const visit=await call("managerA","org-a","/api/home-services/assignments/"+assignmentId+"/visits","POST",{
    scheduled_start_at:"2099-01-10T09:00:00.000Z",scheduled_end_at:"2099-01-10T12:00:00.000Z"
  });
  assert.equal(visit.response.status,201);
  const visitId=visit.payload.visit.id;
  for(const actor of ["clientA","providerA","managerA"]){
    const visits=await call(actor,"org-a","/api/home-services/visits");
    assert.equal(visits.response.status,200,actor);
    assert.equal(visits.payload.items.length,1,actor);
  }
  const tenantBVisits=await call("managerB","org-b","/api/home-services/visits");
  assert.equal(tenantBVisits.response.status,200);
  assert.equal(tenantBVisits.payload.items.length,0);

  const onSiteRace=await Promise.all([
    call("providerA","org-a","/api/home-services/visits/"+visitId+"/status","POST",{status:"PROVIDER_ON_SITE"}),
    call("providerA","org-a","/api/home-services/visits/"+visitId+"/status","POST",{status:"PROVIDER_ON_SITE"})
  ]);
  assert.deepEqual(onSiteRace.map(x=>x.response.status).sort(),[200,409]);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND event_type='VISIT_PROVIDER_ON_SITE' AND json_extract(metadata_json,'$.visit_id')=?").get(visitId).n),1);
  for(const state of ["IN_PROGRESS","COMPLETED"]){
    const transitionRace=await Promise.all([
      call("providerA","org-a","/api/home-services/visits/"+visitId+"/status","POST",{status:state}),
      call("providerA","org-a","/api/home-services/visits/"+visitId+"/status","POST",{status:state})
    ]);
    assert.deepEqual(transitionRace.map(x=>x.response.status).sort(),[200,409],state);
    assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND event_type=? AND json_extract(metadata_json,'$.visit_id')=?").get("VISIT_"+state,visitId).n),1,state);
  }
  const providerEvidence=await call("providerA","org-a","/api/home-services/visits/"+visitId+"/evidence","POST",{evidence_type:"PROVIDER_NOTE",object_key:"private/evidence/provider-note"});
  assert.equal(providerEvidence.response.status,200);
  const clientEvidence=await call("clientA","org-a","/api/home-services/visits/"+visitId+"/evidence","POST",{evidence_type:"CLIENT_CONFIRMATION",object_key:"private/evidence/client-confirmation",consent_confirmed:true});
  assert.equal(clientEvidence.response.status,200);
  const forgedEvidence=await call("providerA","org-a","/api/home-services/visits/"+visitId+"/evidence","POST",{evidence_type:"CLIENT_CONFIRMATION",object_key:"private/evidence/forged",consent_confirmed:true});
  assert.equal(forgedEvidence.response.status,403);
  assert.equal(forgedEvidence.payload.error,"EVIDENCE_TYPE_ACTOR_MISMATCH");

  const dispute=await call("clientA","org-a","/api/home-services/requests/"+requestId+"/disputes","POST",{category:"QUALITY",description_object_key:"private/disputes/description"});
  assert.equal(dispute.response.status,201);
  const disputeId=dispute.payload.dispute.id;
  for(const actor of ["clientA","providerA","managerA"]){
    const disputes=await call(actor,"org-a","/api/home-services/disputes");
    assert.equal(disputes.response.status,200,actor);
    assert.equal(disputes.payload.items.length,1,actor);
  }
  const tenantBDisputes=await call("managerB","org-b","/api/home-services/disputes");
  assert.equal(tenantBDisputes.response.status,200);
  assert.equal(tenantBDisputes.payload.items.length,0);

  const investigatingRace=await Promise.all([
    call("managerA","org-a","/api/home-services/disputes/"+disputeId+"/resolve","POST",{status:"INVESTIGATING"}),
    call("managerA","org-a","/api/home-services/disputes/"+disputeId+"/resolve","POST",{status:"INVESTIGATING"})
  ]);
  assert.deepEqual(investigatingRace.map(x=>x.response.status).sort(),[200,409]);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND event_type='DISPUTE_INVESTIGATING' AND json_extract(metadata_json,'$.dispute_id')=?").get(disputeId).n),1);
  for(const [state,key] of [["RESOLVED","private/disputes/resolution"],["CLOSED","private/disputes/closure"]]){
    const body={status:state};
    if(key) body.resolution_object_key=key;
    const transitionRace=await Promise.all([
      call("managerA","org-a","/api/home-services/disputes/"+disputeId+"/resolve","POST",body),
      call("managerA","org-a","/api/home-services/disputes/"+disputeId+"/resolve","POST",body)
    ]);
    assert.deepEqual(transitionRace.map(x=>x.response.status).sort(),[200,409],state);
    assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' AND event_type=? AND json_extract(metadata_json,'$.dispute_id')=?").get("DISPUTE_"+state,disputeId).n),1,state);
  }

  const events=Object.fromEntries(database.prepare("SELECT event_type,COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' GROUP BY event_type").all().map(row=>[row.event_type,Number(row.n)]));
  for(const event of ["SAFETY_REVIEW_CLEARED","QUOTE_ISSUED","QUOTE_ACCEPTED","PROVIDER_ASSIGNMENT_PROPOSED","PROVIDER_ASSIGNMENT_ACCEPTED","VISIT_COMPLETED","DISPUTE_OPENED","DISPUTE_INVESTIGATING","DISPUTE_RESOLVED","DISPUTE_CLOSED"]) assert.equal(events[event],1,event);
  assert.equal(events.REQUEST_SUBMITTED,2);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_provider_check_events WHERE organization_id='org-a'").get().n),4);
  assert.equal(database.prepare("PRAGMA foreign_key_check").all().length,0);
});
