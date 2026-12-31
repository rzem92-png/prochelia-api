import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash, randomUUID, webcrypto } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import worker, { homeServicesProviderOperations, homeServicesQuotes } from "../src/index.js";
import { scanAndPromoteHomeServiceEvidence } from "../src/home-service-evidence-lifecycle.js";
import { planExpiredHomeServiceEvidencePurge } from "../src/home-service-evidence-lifecycle.js";
import { canonicalHomeServiceScannerAttestationPayload, verifyHomeServiceScannerAttestation } from "../src/home-service-evidence-scanner.js";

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

const SCANNER_TEST_KEY="runtime-scanner-attestation-key-with-more-than-32-bytes";
function base64url(bytes){
  let binary="";
  for(const byte of bytes) binary+=String.fromCharCode(byte);
  return btoa(binary).replaceAll("+","-").replaceAll("/","_").replace(/=+$/g,"");
}
async function signedScannerAttestation({organizationId,intentId,objectId,bytes,mime,verdict="CLEAN",now=Date.now()}){
  const value={
    protocol_version:1,
    organization_id:organizationId,
    intent_id:intentId,
    object_id:objectId,
    size_bytes:bytes.byteLength,
    verdict,
    sha256:createHash("sha256").update(bytes).digest("hex"),
    detected_mime:mime,
    scanner_name:"ClamAV",
    scanner_version:"1.0.0",
    engine_version:"1.2.3",
    signature_database_version:"runtime-test-signatures",
    signature_database_updated_at:new Date(now-60_000).toISOString(),
    scanned_at:new Date(now).toISOString()
  };
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(SCANNER_TEST_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(canonicalHomeServiceScannerAttestationPayload(value))));
  return {...value,signature:base64url(signature)};
}

async function resignScannerAttestation(value,keyValue=SCANNER_TEST_KEY){
  const unsigned={...value};
  delete unsigned.signature;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(keyValue),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(canonicalHomeServiceScannerAttestationPayload(unsigned))));
  return {...unsigned,signature:base64url(signature)};
}

async function createDatabase() {
  const database=new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  const directory=new URL("../migrations-preview-canonical/",import.meta.url);
  const files=(await readdir(directory)).filter(name=>/^\d{4}_.+\.sql$/.test(name)).sort();
  assert.equal(files.length,35,"canonical Preview migrations 0000–0032 plus 0034–0035");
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

  async function call(actorKey,org,path,method="GET",body,extra={},callEnv=env){
    const actor=actors[actorKey],headers=new Headers({cookie:"prochelia_session="+tokens[actor.id],"x-organization-id":org,...extra});
    if(body!==undefined) headers.set("content-type","application/json");
    const response=await worker.fetch(new Request("https://api.example.test"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),callEnv);
    return {response,payload:await response.json()};
  }
  async function callRaw(actorKey,org,path,method,body,extra={},callEnv=env){
    const actor=actors[actorKey],headers=new Headers({cookie:"prochelia_session="+tokens[actor.id],"x-organization-id":org,...extra});
    const response=await worker.fetch(new Request("https://api.example.test"+path,{method,headers,body}),callEnv);
    return {response,payload:await response.json()};
  }

  const status=await call("clientA","org-a","/api/home-services/status");
  assert.equal(status.response.status,200);
  assert.equal(status.payload.enabled,true);
  assert.equal(status.payload.environment,"PREVIEW");
  assert.equal(status.payload.capabilities.payments,false);
  assert.equal(status.payload.capabilities.evidence,false);

  const evidenceReadyStatus=await worker.fetch(new Request("https://api.example.test/api/home-services/status",{
    headers:{cookie:"prochelia_session="+tokens["client-a"],"x-organization-id":"org-a"}
  }),{
    ...env,
    HOME_SERVICE_EVIDENCE:{put:async()=>null,head:async()=>null,get:async()=>null},
    HOME_SERVICE_EVIDENCE_SCANNER:{fetch:async()=>new Response("{}")},
    HOME_SERVICE_SCANNER_ATTESTATION_KEY:"test-attestation-key-at-least-32-bytes-long"
  });
  assert.equal(evidenceReadyStatus.status,200);
  assert.equal((await evidenceReadyStatus.json()).capabilities.evidence,true);

  const missingScannerStatus=await worker.fetch(new Request("https://api.example.test/api/home-services/status",{
    headers:{cookie:"prochelia_session="+tokens["client-a"],"x-organization-id":"org-a"}
  }),{
    ...env,
    HOME_SERVICE_EVIDENCE:{put:async()=>null,head:async()=>null,get:async()=>null},
    HOME_SERVICE_SCANNER_ATTESTATION_KEY:"test-attestation-key-at-least-32-bytes-long"
  });
  assert.equal((await missingScannerStatus.json()).capabilities.evidence,false);

  // The Preview feature flag must never override an explicit production environment.
  const productionGuard=await worker.fetch(new Request("https://api.example.test/api/home-services/requests",{
    method:"POST",
    headers:{
      cookie:"prochelia_session="+tokens["client-a"],
      "x-organization-id":"org-a",
      "content-type":"application/json"
    },
    body:JSON.stringify({service_code:"HOME_CLEAN",urgency:"NORMAL"})
  }),{...env,APP_ENV:"production",BELYBUZ_HOME_SERVICES_ENABLED:"true"});
  assert.equal(productionGuard.status,503);
  assert.equal((await productionGuard.json()).error,"HOME_SERVICES_PREVIEW_ONLY");

  const createdA=await call("clientA","org-a","/api/home-services/requests","POST",{
    service_code:"HOME_CLEAN",urgency:"NORMAL",
    requested_start_at:"2099-01-10T09:00:00.000Z",requested_end_at:"2099-01-10T12:00:00.000Z"
  },{"Idempotency-Key":"runtime-request-a-0001"});
  assert.equal(createdA.response.status,201);
  const requestId=createdA.payload.request.id;

  // Authenticated intent creation + private R2 upload. A simulated D1 failure after
  // the conditional R2 PUT must be recoverable from private object metadata.
  const evidenceObjects=new Map();
  const evidenceBucket={
    head:async key=>{
      const item=evidenceObjects.get(key);
      return item?{size:item.bytes.byteLength,etag:item.etag,customMetadata:item.customMetadata}:null;
    },
    put:async(key,value,options)=>{
      if(options?.onlyIf?.etagDoesNotMatch==="*"&&evidenceObjects.has(key)) return null;
      const bytes=value instanceof Uint8Array?new Uint8Array(value):new Uint8Array(await new Response(value).arrayBuffer());
      const item={bytes,etag:"r2-etag-"+randomUUID(),customMetadata:options.customMetadata};
      evidenceObjects.set(key,item);
      return {size:bytes.byteLength,etag:item.etag,customMetadata:item.customMetadata};
    },
    get:async key=>{
      const item=evidenceObjects.get(key);
      if(!item)return null;
      return {size:item.bytes.byteLength,etag:item.etag,body:new ReadableStream({start(controller){controller.enqueue(item.bytes);controller.close();}})};
    }
  };
  const evidenceEnv={...env,HOME_SERVICE_EVIDENCE:evidenceBucket,HOME_SERVICE_CONSENT_REFERENCE_KEY:"test-only-consent-reference-key-32-bytes-minimum"};
  const uploadBytes=new TextEncoder().encode("private provider qualification evidence");
  const uploadDigest=createHash("sha256").update(uploadBytes).digest("hex");
  const intentCreated=await call("managerA","org-a","/api/home-services/evidence-intents","POST",{
    subject_type:"PROVIDER_CHECK",request_id:requestId,provider_user_id:"provider-a",
    provider_check_type:"SKILL",evidence_type:"SKILL",declared_mime:"application/pdf",
    max_bytes:1024,expected_sha256:uploadDigest
  },{},evidenceEnv);
  assert.equal(intentCreated.response.status,201,JSON.stringify(intentCreated.payload));
  const evidenceIntentId=intentCreated.payload.intent.id;
  const uploadToken=intentCreated.payload.upload_token;
  assert.match(uploadToken,/^[A-Za-z0-9_-]{43}$/);
  const storedIntent=database.prepare("SELECT upload_token_hash,status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",evidenceIntentId);
  assert.equal(storedIntent.upload_token_hash,tokenHash(uploadToken));
  assert.notEqual(storedIntent.upload_token_hash,uploadToken);

  const wrongToken=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":"A".repeat(43)
  },evidenceEnv);
  assert.equal(wrongToken.response.status,403);
  const wrongActor=await callRaw("providerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":uploadToken
  },evidenceEnv);
  assert.equal(wrongActor.response.status,403);
  const wrongTenant=await callRaw("managerB","org-b","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":uploadToken
  },evidenceEnv);
  assert.equal(wrongTenant.response.status,404);
  const wrongMime=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"image/png","x-home-service-upload-token":uploadToken
  },evidenceEnv);
  assert.equal(wrongMime.response.status,415);

  const originalBatch=evidenceEnv.DB.batch.bind(evidenceEnv.DB);
  let failMetadataCommit=true;
  evidenceEnv.DB.batch=async statements=>{
    if(failMetadataCommit){failMetadataCommit=false;throw new Error("simulated transient D1 batch failure");}
    return originalBatch(statements);
  };
  // Enforce the actual streamed byte limit and reject a false Content-Length
  // before any private R2 object is created or D1 intent state is advanced.
  const boundedIntent=await call("managerA","org-a","/api/home-services/evidence-intents","POST",{
    subject_type:"PROVIDER_CHECK",request_id:requestId,provider_user_id:"provider-a",
    provider_check_type:"RIGHT_TO_WORK",evidence_type:"RIGHT_TO_WORK",declared_mime:"application/pdf",
    max_bytes:8
  },{},evidenceEnv);
  assert.equal(boundedIntent.response.status,201,JSON.stringify(boundedIntent.payload));
  const boundedIntentId=boundedIntent.payload.intent.id;
  const boundedUploadPath="/api/home-services/evidence-intents/"+boundedIntentId+"/upload";
  const tooLargeUpload=await callRaw("managerA","org-a",boundedUploadPath,"PUT",new TextEncoder().encode("123456789"),{
    "content-type":"application/pdf","x-home-service-upload-token":boundedIntent.payload.upload_token
  },evidenceEnv);
  assert.equal(tooLargeUpload.response.status,413,JSON.stringify(tooLargeUpload.payload));
  assert.equal(tooLargeUpload.payload.error,"EVIDENCE_TOO_LARGE");
  const mismatchedLengthUpload=await callRaw("managerA","org-a",boundedUploadPath,"PUT",new TextEncoder().encode("1234"),{
    "content-type":"application/pdf","content-length":"5",
    "x-home-service-upload-token":boundedIntent.payload.upload_token
  },evidenceEnv);
  assert.equal(mismatchedLengthUpload.response.status,400,JSON.stringify(mismatchedLengthUpload.payload));
  assert.equal(mismatchedLengthUpload.payload.error,"EVIDENCE_CONTENT_LENGTH_MISMATCH");
  const boundedIntentState=database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",boundedIntentId);
  assert.equal(boundedIntentState.status,"CREATED");
  assert.equal(evidenceObjects.has("quarantine/org-a/"+boundedIntentId+"/"+boundedIntentId),false);

  const firstUpload=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":uploadToken
  },evidenceEnv);
  assert.equal(firstUpload.response.status,503);
  assert.equal(evidenceObjects.size,1,"private R2 object remains quarantined for reconciliation");
  evidenceEnv.DB.batch=originalBatch;
  const recoveredUpload=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":uploadToken
  },evidenceEnv);
  assert.equal(recoveredUpload.response.status,200,JSON.stringify(recoveredUpload.payload));
  assert.equal(recoveredUpload.payload.idempotent,true);
  assert.equal("object_key" in recoveredUpload.payload,false);
  const uploadedIntent=database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",evidenceIntentId);
  const uploadedObject=database.prepare("SELECT status,sha256,etag FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?").get("org-a",evidenceIntentId);
  assert.equal(uploadedIntent.status,"UPLOADED");
  assert.equal(uploadedObject.status,"QUARANTINED");
  assert.equal(uploadedObject.sha256,uploadDigest);
  assert.ok(uploadedObject.etag);
  const uploadReplay=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":uploadToken
  },evidenceEnv);
  assert.equal(uploadReplay.response.status,200);
  assert.equal(uploadReplay.payload.idempotent,true);

  // A D1 batch may commit the quarantine-object INSERT while the conditional
  // intent UPDATE affects zero rows. The route must verify and reconcile state.
  const partialIntent=await call("managerA","org-a","/api/home-services/evidence-intents","POST",{
    subject_type:"PROVIDER_CHECK",request_id:requestId,provider_user_id:"provider-a",
    provider_check_type:"INSURANCE",evidence_type:"INSURANCE",declared_mime:"application/pdf",
    max_bytes:1024
  },{},evidenceEnv);
  assert.equal(partialIntent.response.status,201,JSON.stringify(partialIntent.payload));
  const partialBatchToken=partialIntent.payload.upload_token;
  const normalBatch=evidenceEnv.DB.batch.bind(evidenceEnv.DB);
  evidenceEnv.DB.batch=async statements=>{
    database.exec("BEGIN IMMEDIATE");
    try {
      const inserted=statements[0].runSync();
      database.exec("COMMIT");
      return [inserted,{success:true,meta:{changes:0}}];
    } catch(error) {
      database.exec("ROLLBACK");
      throw error;
    }
  };
  const partialBatchUpload=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+partialIntent.payload.intent.id+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":partialBatchToken
  },evidenceEnv);
  assert.equal(partialBatchUpload.response.status,200,JSON.stringify(partialBatchUpload.payload));
  assert.equal(partialBatchUpload.payload.idempotent,true);
  evidenceEnv.DB.batch=normalBatch;
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",partialIntent.payload.intent.id).status,"UPLOADED");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?").get("org-a",partialIntent.payload.intent.id).status,"QUARANTINED");

  // If the intent expires during the R2 PUT, the D1 promotion must remain closed.
  const expiringIntent=await call("managerA","org-a","/api/home-services/evidence-intents","POST",{
    subject_type:"PROVIDER_CHECK",request_id:requestId,provider_user_id:"provider-a",
    provider_check_type:"IDENTITY",evidence_type:"IDENTITY",declared_mime:"application/pdf",
    max_bytes:1024
  },{},evidenceEnv);
  assert.equal(expiringIntent.response.status,201,JSON.stringify(expiringIntent.payload));
  const originalExpiryBatch=evidenceEnv.DB.batch.bind(evidenceEnv.DB);
  evidenceEnv.DB.batch=async statements=>{
    database.exec("BEGIN IMMEDIATE");
    try {
      const inserted=statements[0].runSync();
      database.exec("COMMIT");
      return [inserted,{success:true,meta:{changes:0}}];
    } catch(error) {
      database.exec("ROLLBACK");
      throw error;
    }
  };
  const realDateNow=Date.now;
  let expiryClockCalls=0;
  // Session validation consumes the first clock read; the two upload checks remain valid, then reconciliation sees expiry.
  Date.now=()=>++expiryClockCalls<=3?realDateNow():realDateNow()+16*60*1000;
  let expiredDuringUpload;
  try {
    expiredDuringUpload=await callRaw("managerA","org-a","/api/home-services/evidence-intents/"+expiringIntent.payload.intent.id+"/upload","PUT",uploadBytes,{
      "content-type":"application/pdf","x-home-service-upload-token":expiringIntent.payload.upload_token
    },evidenceEnv);
  } finally {
    Date.now=realDateNow;
    evidenceEnv.DB.batch=originalExpiryBatch;
  }
  assert.equal(expiredDuringUpload.response.status,410,JSON.stringify(expiredDuringUpload.payload));
  assert.equal(expiredDuringUpload.payload.error,"EVIDENCE_INTENT_EXPIRED");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",expiringIntent.payload.intent.id).status,"CREATED");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?").get("org-a",expiringIntent.payload.intent.id).status,"QUARANTINED");

  async function raceUploadIntent(label,providerCheckType,bodies,expectedStatuses) {
    const intent=await call("managerA","org-a","/api/home-services/evidence-intents","POST",{
      subject_type:"PROVIDER_CHECK",request_id:requestId,provider_user_id:"provider-a",
      provider_check_type:providerCheckType,evidence_type:providerCheckType,
      declared_mime:"application/pdf",max_bytes:1024
    },{},evidenceEnv);
    assert.equal(intent.response.status,201,JSON.stringify(intent.payload));
    const key="quarantine/org-a/"+intent.payload.intent.id+"/"+intent.payload.intent.id;
    const originalHead=evidenceBucket.head;
    let missingReads=0,releaseBarrier;
    const bothMissing=new Promise(resolve=>{releaseBarrier=resolve;});
    evidenceBucket.head=async objectKey=>{
      const current=await originalHead(objectKey);
      if(objectKey===key&&!current) {
        missingReads++;
        if(missingReads===2) releaseBarrier();
        await bothMissing;
      }
      return current;
    };
    let results;
    try {
      results=await Promise.all(bodies.map(body=>callRaw("managerA","org-a","/api/home-services/evidence-intents/"+intent.payload.intent.id+"/upload","PUT",body,{
        "content-type":"application/pdf","x-home-service-upload-token":intent.payload.upload_token
      },evidenceEnv)));
    } finally {
      evidenceBucket.head=originalHead;
    }
    assert.deepEqual(results.map(x=>x.response.status).sort((a,b)=>a-b),expectedStatuses,label);
    const finalIntent=database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",intent.payload.intent.id);
    const finalObject=database.prepare("SELECT status,sha256 FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?").get("org-a",intent.payload.intent.id);
    return {intentId:intent.payload.intent.id,finalIntent,finalObject};
  }
  const identicalRace=await raceUploadIntent("identical","RIGHT_TO_WORK",[uploadBytes,uploadBytes],[200,201]);
  assert.equal(identicalRace.finalIntent.status,"UPLOADED");
  assert.equal(identicalRace.finalObject.status,"QUARANTINED");
  assert.equal(identicalRace.finalObject.sha256,uploadDigest);
  const divergentBytesA=new TextEncoder().encode("evidence candidate A");
  const divergentBytesB=new TextEncoder().encode("evidence candidate B");
  const divergentRace=await raceUploadIntent("divergent","IDENTITY",[divergentBytesA,divergentBytesB],[201,409]);
  assert.equal(divergentRace.finalIntent.status,"UPLOADED");
  assert.equal(divergentRace.finalObject.status,"QUARANTINED");
  const divergentDigests=[
    createHash("sha256").update(divergentBytesA).digest("hex"),
    createHash("sha256").update(divergentBytesB).digest("hex")
  ];
  assert.ok(divergentDigests.includes(divergentRace.finalObject.sha256));

  const scanWithoutBinding=await call("managerA","org-a","/api/home-services/evidence-intents/"+evidenceIntentId+"/scan","POST",{}, {},evidenceEnv);
  assert.equal(scanWithoutBinding.response.status,503);
  assert.equal(scanWithoutBinding.payload.code,"HOME_SERVICE_SCANNER_UNAVAILABLE");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",evidenceIntentId).status,"UPLOADED");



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

  // Synthetic verified evidence fixtures satisfy the schema's PASS invariant.
  // The actual API remains fail-closed because no production scanner is integrated.
  for(const [type,scope,outcome] of [
    ["SKILL","HOME_CLEAN","PASS"],
    ["INSURANCE","*","PASS"],
    ["IDENTITY","*","PASS"],
    ["RIGHT_TO_WORK","*","NOT_APPLICABLE"]
  ]){
    let evidenceKey=null;
    if(outcome==="PASS"){
      const intentId="intent-runtime-"+type.toLowerCase();
      const objectId="object-runtime-"+type.toLowerCase();
      evidenceKey="quarantine/org-a/"+intentId+"/verified";
      const digest=({SKILL:"c",INSURANCE:"d",IDENTITY:"e"})[type].repeat(64);
      database.prepare("INSERT INTO home_service_evidence_intents(id,organization_id,request_id,subject_type,provider_user_id,provider_check_type,evidence_type,declared_mime,max_bytes,expected_sha256,upload_token_hash,expires_at,created_by_user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .run(intentId,"org-a",requestId,"PROVIDER_CHECK","provider-a",type,type,"application/pdf",1024,digest,tokenHash(randomUUID()+randomUUID()),"2099-01-01T00:00:00.000Z","manager-a");
      database.prepare("INSERT INTO home_service_evidence_objects(id,organization_id,intent_id,object_key,byte_size,declared_mime) VALUES(?,?,?,?,?,?)")
        .run(objectId,"org-a",intentId,evidenceKey,100,"application/pdf");
      database.prepare("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id='manager-a' WHERE id=?").run(intentId);
      database.prepare("UPDATE home_service_evidence_objects SET status='SCANNING' WHERE id=?").run(objectId);
      database.prepare("UPDATE home_service_evidence_intents SET status='SCANNING',updated_by_user_id='manager-a' WHERE id=?").run(intentId);
      const leaseOne=tokenHash(randomUUID()+randomUUID());
      const leaseTwo=tokenHash(randomUUID()+randomUUID());
      database.prepare("UPDATE home_service_evidence_objects SET scan_lease_token_hash=?,scan_lease_expires_at=datetime('now','+5 minutes'),scan_attempt_count=1 WHERE id=?")
        .run(leaseOne,objectId);
      assert.throws(
        ()=>database.prepare("UPDATE home_service_evidence_objects SET scan_lease_token_hash=?,scan_lease_expires_at=datetime('now','+5 minutes'),scan_attempt_count=2 WHERE id=?").run(leaseTwo,objectId),
        /HOME_SERVICE_EVIDENCE_SCAN_LEASE_OWNED_OR_ATTEMPT_INVALID/
      );
      database.prepare("UPDATE home_service_evidence_objects SET scan_lease_token_hash=NULL,scan_lease_expires_at=NULL WHERE id=? AND scan_lease_token_hash=?")
        .run(objectId,leaseOne);
      database.prepare("UPDATE home_service_evidence_objects SET scan_lease_token_hash=?,scan_lease_expires_at=datetime('now','+5 minutes'),scan_attempt_count=2 WHERE id=?")
        .run(leaseTwo,objectId);
      database.prepare("UPDATE home_service_evidence_objects SET status='VERIFIED',scan_status='CLEAN',scanner_name='test-scanner',scanner_version='test-1',scanner_engine_version='test-engine-1',scanner_signature_version='test-signatures-1',scanner_signature_updated_at=CURRENT_TIMESTAMP,scanner_attestation_sha256='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',scanned_at=CURRENT_TIMESTAMP,detected_mime='application/pdf',sha256=?,scan_lease_token_hash=NULL,scan_lease_expires_at=NULL WHERE id=?")
        .run(digest,objectId);
      database.prepare("UPDATE home_service_evidence_intents SET status='VERIFIED',updated_by_user_id='manager-a' WHERE id=?").run(intentId);
    }
    database.prepare("INSERT INTO home_service_provider_checks(id,organization_id,provider_user_id,check_type,scope_code,outcome,evidence_object_key,checked_at,expires_at,reviewed_by_user_id) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run("check-"+type,"org-a","provider-a",type,scope,outcome,evidenceKey,"2026-01-01T00:00:00.000Z","2099-01-01T00:00:00.000Z","manager-a");
  }
  // A verified evidence object is a single-use qualification source.
  // The provider-check insert consumes its intent; replaying the same object
  // for another PASS check must be rejected by the canonical D1 trigger.
  const consumedProviderEvidence=database.prepare(
    "SELECT i.status,c.id,c.evidence_object_key FROM home_service_provider_checks c JOIN home_service_evidence_objects o ON o.organization_id=c.organization_id AND o.object_key=c.evidence_object_key JOIN home_service_evidence_intents i ON i.organization_id=o.organization_id AND i.id=o.intent_id WHERE c.organization_id='org-a' AND c.provider_user_id='provider-a' AND c.outcome='PASS' ORDER BY c.id"
  ).all();
  assert.equal(consumedProviderEvidence.length,3);
  assert.equal(consumedProviderEvidence.every(row=>row.status==="CONSUMED"),true);
  const consumedSkillEvidence=consumedProviderEvidence.find(row=>row.id==="check-SKILL");
  assert.ok(consumedSkillEvidence?.evidence_object_key);
  const checksBeforeEvidenceReplay=Number(database.prepare(
    "SELECT COUNT(*) AS n FROM home_service_provider_checks WHERE organization_id='org-a' AND provider_user_id='provider-a'"
  ).get().n);
  assert.throws(()=>database.prepare(
    "INSERT INTO home_service_provider_checks(id,organization_id,provider_user_id,check_type,scope_code,outcome,evidence_object_key,checked_at,expires_at,reviewed_by_user_id) VALUES('check-skill-evidence-replay','org-a','provider-a','SKILL','HOME_CLEAN','PASS',?,'2026-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z','manager-a')"
  ).run(consumedSkillEvidence.evidence_object_key),/HOME_SERVICE_PROVIDER_CHECK_REQUIRES_VERIFIED_EVIDENCE/);
  assert.equal(Number(database.prepare(
    "SELECT COUNT(*) AS n FROM home_service_provider_checks WHERE organization_id='org-a' AND provider_user_id='provider-a'"
  ).get().n),checksBeforeEvidenceReplay);

  const providerPass=await call("managerA","org-a","/api/home-services/providers/provider-a/checks","POST",{
    check_type:"SKILL",scope_code:"HOME_CLEAN",outcome:"PASS",checked_at:"2026-01-01T00:00:00.000Z",expires_at:"2099-01-01T00:00:00.000Z",evidence_object_key:"private/checks/new-skill"
  });
  assert.equal(providerPass.response.status,503);
  assert.equal(providerPass.payload.error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");

  const forgedPendingEvidence=await call("managerA","org-a","/api/home-services/providers/provider-a/checks","POST",{
    check_type:"SKILL",scope_code:"HOME_CLEAN",outcome:"PENDING",checked_at:"2026-01-01T00:00:00.000Z",expires_at:"2099-01-01T00:00:00.000Z",evidence_object_key:"private/checks/not-verified"
  });
  assert.equal(forgedPendingEvidence.response.status,400);
  assert.equal(forgedPendingEvidence.payload.error,"INVALID_PROVIDER_CHECK");

  const providerHistory=await call("managerA","org-a","/api/home-services/providers/provider-a/checks");
  assert.equal(providerHistory.response.status,200);
  assert.equal(providerHistory.payload.items.length,4);
  assert.equal(providerHistory.payload.items.every(x=>!("evidence_object_key" in x)),true);

  const eligibleDirectory=await call("managerA","org-a","/api/home-services/providers/eligible?service_code=HOME_CLEAN");
  assert.equal(eligibleDirectory.response.status,503);
  assert.equal(eligibleDirectory.payload.error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");

  const assignment=await call("managerA","org-a","/api/home-services/requests/"+requestId+"/assignments","POST",{provider_user_id:"provider-a",quote_id:quoteId});
  assert.equal(assignment.response.status,503);
  assert.equal(assignment.payload.error,"PROVIDER_EVIDENCE_PIPELINE_NOT_READY");
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_assignments WHERE organization_id='org-a'").get().n),0);

  const inbox=await call("providerA","org-a","/api/home-services/providers/me/assignments");
  assert.equal(inbox.response.status,200);
  assert.equal(inbox.payload.items.length,0);
  const clientAssignments=await call("clientA","org-a","/api/home-services/requests/"+requestId+"/assignments");
  assert.equal(clientAssignments.response.status,200);
  assert.equal(clientAssignments.payload.items.length,0);

  for(const actor of ["clientA","providerA","managerA"]){
    const visits=await call(actor,"org-a","/api/home-services/visits");
    assert.equal(visits.response.status,200,actor);
    assert.equal(visits.payload.items.length,0,actor);
  }
  const tenantBVisits=await call("managerB","org-b","/api/home-services/visits");
  assert.equal(tenantBVisits.response.status,200);
  assert.equal(tenantBVisits.payload.items.length,0);

  const visitRequestCreated=await call("clientA","org-a","/api/home-services/requests","POST",{
    service_code:"HOME_CLEAN",urgency:"NORMAL",
    requested_start_at:"2099-01-11T09:00:00.000Z",requested_end_at:"2099-01-11T12:00:00.000Z"
  },{"Idempotency-Key":"visit-evidence-request-0001"});
  assert.equal(visitRequestCreated.response.status,201,JSON.stringify(visitRequestCreated.payload));
  const visitRequestId=visitRequestCreated.payload.request.id;
  const visitSafety=await call("managerA","org-a","/api/home-services/requests/"+visitRequestId+"/safety-review","POST",{outcome:"CLEARED"});
  assert.equal(visitSafety.response.status,200);
  const visitQuote=await call("managerA","org-a","/api/home-services/requests/"+visitRequestId+"/quotes","POST",{
    total_amount_minor:12500,provider_amount_minor:10000,platform_fee_minor:2500,valid_until:"2099-01-01T00:00:00.000Z"
  });
  assert.equal(visitQuote.response.status,201);
  const visitQuoteAccepted=await call("clientA","org-a","/api/home-services/quotes/"+visitQuote.payload.quote.id+"/accept","POST",{});
  assert.equal(visitQuoteAccepted.response.status,200);
  database.prepare("INSERT INTO home_service_assignments(id,organization_id,request_id,quote_id,provider_user_id,status) VALUES('assignment-evidence-upload','org-a',?,?,'provider-a','PROPOSED')")
    .run(visitRequestId,visitQuote.payload.quote.id);
  database.prepare("UPDATE home_service_assignments SET status='ACCEPTED',accepted_at=CURRENT_TIMESTAMP WHERE organization_id='org-a' AND id='assignment-evidence-upload' AND status='PROPOSED'").run();
  database.prepare("INSERT INTO home_service_visits(id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at,status) VALUES('visit-evidence-upload','org-a',?,'assignment-evidence-upload','2099-01-11T09:00:00.000Z','2099-01-11T10:00:00.000Z','SCHEDULED')").run(visitRequestId);
  const visitIntent=await call("providerA","org-a","/api/home-services/evidence-intents","POST",{
    subject_type:"VISIT",request_id:visitRequestId,visit_id:"visit-evidence-upload",
    evidence_type:"BEFORE",declared_mime:"application/pdf",max_bytes:1024
  },{},evidenceEnv);
  assert.equal(visitIntent.response.status,201,JSON.stringify(visitIntent.payload));
  assert.equal(visitIntent.payload.intent.consent_required,true);
  assert.equal(visitIntent.payload.intent.consent_recorded,false);
  const clientEvidenceInbox=await call("clientA","org-a","/api/home-services/evidence-intents?request_id="+encodeURIComponent(visitRequestId),"GET",undefined,{},evidenceEnv);
  assert.equal(clientEvidenceInbox.response.status,200,JSON.stringify(clientEvidenceInbox.payload));
  assert.equal(clientEvidenceInbox.payload.items.length,1);
  assert.match(clientEvidenceInbox.payload.items[0].intent_id,/^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(clientEvidenceInbox.payload.items[0].intent_id,visitIntent.payload.intent.id);
  assert.equal("upload_token_hash" in clientEvidenceInbox.payload.items[0],false);
  assert.equal(clientEvidenceInbox.payload.items[0].consent_required,true);
  assert.equal(clientEvidenceInbox.payload.items[0].consent_recorded,false);
  assert.equal("upload_token" in clientEvidenceInbox.payload.items[0],false);
  assert.equal("object_key" in clientEvidenceInbox.payload.items[0],false);
  const managerEvidenceInbox=await call("managerA","org-a","/api/home-services/evidence-intents?request_id="+encodeURIComponent(visitRequestId),"GET",undefined,{},evidenceEnv);
  assert.equal(managerEvidenceInbox.response.status,200);
  const providerEvidenceInbox=await call("providerA","org-a","/api/home-services/evidence-intents?request_id="+encodeURIComponent(visitRequestId),"GET",undefined,{},evidenceEnv);
  assert.equal(providerEvidenceInbox.response.status,200);
  assert.equal(providerEvidenceInbox.payload.items.length,1);
  const unrelatedProviderInbox=await call("providerA","org-a","/api/home-services/evidence-intents?request_id="+encodeURIComponent(requestId),"GET",undefined,{},evidenceEnv);
  assert.equal(unrelatedProviderInbox.response.status,404);
  const deniedEvidenceInbox=await call("clientB","org-a","/api/home-services/evidence-intents?request_id="+encodeURIComponent(visitRequestId),"GET",undefined,{},evidenceEnv);
  assert.equal(deniedEvidenceInbox.response.status,403);
  const visitUploadToken=visitIntent.payload.upload_token;
  const blockedBeforeConsent=await callRaw("providerA","org-a","/api/home-services/evidence-intents/"+visitIntent.payload.intent.id+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":visitUploadToken
  },evidenceEnv);
  assert.equal(blockedBeforeConsent.response.status,409);
  assert.equal(blockedBeforeConsent.payload.error,"CLIENT_CONSENT_REQUIRED");
  const publicConsentRef=clientEvidenceInbox.payload.items[0].intent_id;
  const managerConsent=await call("managerA","org-a","/api/home-services/evidence-intents/"+publicConsentRef+"/consent","POST",{confirmed:true},{},evidenceEnv);
  assert.equal(managerConsent.response.status,403);
  const rawPrimaryKeyConsent=await call("clientA","org-a","/api/home-services/evidence-intents/"+visitIntent.payload.intent.id+"/consent","POST",{confirmed:true},{},evidenceEnv);
  assert.equal(rawPrimaryKeyConsent.response.status,404);
  const crossTenantConsent=await call("clientB","org-b","/api/home-services/evidence-intents/"+publicConsentRef+"/consent","POST",{confirmed:true},{},evidenceEnv);
  assert.equal(crossTenantConsent.response.status,404);
  const clientConsent=await call("clientA","org-a","/api/home-services/evidence-intents/"+publicConsentRef+"/consent","POST",{confirmed:true},{},evidenceEnv);
  assert.equal(clientConsent.response.status,200,JSON.stringify(clientConsent.payload));
  const replayedClientConsent=await call("clientA","org-a","/api/home-services/evidence-intents/"+publicConsentRef+"/consent","POST",{confirmed:true},{},evidenceEnv);
  assert.equal(replayedClientConsent.response.status,200,JSON.stringify(replayedClientConsent.payload));
  assert.equal(replayedClientConsent.payload.idempotent,true);
  const providerUploadAfterConsent=await callRaw("providerA","org-a","/api/home-services/evidence-intents/"+visitIntent.payload.intent.id+"/upload","PUT",uploadBytes,{
    "content-type":"application/pdf","x-home-service-upload-token":visitUploadToken
  },evidenceEnv);
  assert.equal(providerUploadAfterConsent.response.status,201,JSON.stringify(providerUploadAfterConsent.payload));
  assert.equal(database.prepare("SELECT consent_recorded_by_user_id FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",visitIntent.payload.intent.id).consent_recorded_by_user_id,"client-a");
  // A zero-row conditional update must never be reported as recorded consent.
  // This simulates a concurrent winner between the initial SELECT and UPDATE.
  const afterIntent=await call("providerA","org-a","/api/home-services/evidence-intents","POST",{
    subject_type:"VISIT",request_id:visitRequestId,visit_id:"visit-evidence-upload",
    evidence_type:"AFTER",declared_mime:"application/pdf",max_bytes:1024
  },{},evidenceEnv);
  assert.equal(afterIntent.response.status,201,JSON.stringify(afterIntent.payload));
  const noOpConsentDb={
    prepare(sql){
      if(sql.startsWith("UPDATE home_service_evidence_intents SET consent_recorded_at=")){
        return {bind(){return {run:async()=>({success:true,meta:{changes:0}})}}};
      }
      return evidenceEnv.DB.prepare(sql);
    }
  };
  const afterIntentInbox=await call("clientA","org-a","/api/home-services/evidence-intents?request_id="+encodeURIComponent(visitRequestId),"GET",undefined,{},evidenceEnv);
  const afterConsentRef=afterIntentInbox.payload.items.find(item=>item.evidence_type==="AFTER").intent_id;
  const lostConsentRace=await call("clientA","org-a","/api/home-services/evidence-intents/"+afterConsentRef+"/consent","POST",{confirmed:true},{},{...evidenceEnv,DB:noOpConsentDb});
  assert.equal(lostConsentRace.response.status,409);
  assert.equal(lostConsentRace.payload.error,"EVIDENCE_CONSENT_CONFLICT");
  const stillPending=database.prepare("SELECT consent_recorded_at FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",afterIntent.payload.intent.id);
  assert.equal(stillPending.consent_recorded_at,null);
  const retryConsent=await call("clientA","org-a","/api/home-services/evidence-intents/"+afterConsentRef+"/consent","POST",{confirmed:true},{},evidenceEnv);
  assert.equal(retryConsent.response.status,200,JSON.stringify(retryConsent.payload));
  assert.equal(retryConsent.payload.consent_recorded,true);

  const fakeEvidence=await call("providerA","org-a","/api/home-services/visits/visit-not-created/evidence","POST",{evidence_type:"PROVIDER_NOTE",object_key:"private/evidence/fake"});
  assert.equal(fakeEvidence.response.status,503);
  assert.equal(fakeEvidence.payload.error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");

  const fakeDisputeEvidence=await call("clientA","org-a","/api/home-services/requests/"+requestId+"/disputes","POST",{category:"QUALITY",description_object_key:"private/disputes/unverified"});
  assert.equal(fakeDisputeEvidence.response.status,503);
  assert.equal(fakeDisputeEvidence.payload.error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");

  const dispute=await call("clientA","org-a","/api/home-services/requests/"+requestId+"/disputes","POST",{category:"QUALITY"});
  assert.equal(dispute.response.status,201);
  const disputeId=dispute.payload.dispute.id;

  const forgedConsentIntent=()=>{
    database.prepare("INSERT INTO home_service_evidence_intents(id,organization_id,request_id,subject_type,dispute_id,evidence_type,declared_mime,max_bytes,upload_token_hash,consent_required,consent_recorded_at,consent_recorded_by_user_id,expires_at,created_by_user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run("intent-forged-consent","org-a",requestId,"DISPUTE_DESCRIPTION",disputeId,"DISPUTE_DESCRIPTION","application/pdf",1024,tokenHash(randomUUID()+randomUUID()),1,new Date().toISOString(),"manager-a","2099-01-01T00:00:00.000Z","manager-a");
  };
  assert.throws(forgedConsentIntent,/HOME_SERVICE_EVIDENCE_CLIENT_CONSENT_REQUIRED/);
  database.prepare("INSERT INTO home_service_evidence_intents(id,organization_id,request_id,subject_type,dispute_id,evidence_type,declared_mime,max_bytes,upload_token_hash,consent_required,consent_recorded_at,consent_recorded_by_user_id,expires_at,created_by_user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("intent-valid-consent","org-a",requestId,"DISPUTE_DESCRIPTION",disputeId,"DISPUTE_DESCRIPTION","application/pdf",1024,tokenHash(randomUUID()+randomUUID()),1,new Date().toISOString(),"client-a","2099-01-01T00:00:00.000Z","manager-a");
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_evidence_audit_events WHERE organization_id='org-a' AND intent_id='intent-valid-consent' AND event_type='CONSENT_RECORDED'").get().n),1);

  for(const actor of ["clientA","managerA"]){
    const disputes=await call(actor,"org-a","/api/home-services/disputes");
    assert.equal(disputes.response.status,200,actor);
    assert.equal(disputes.payload.items.length,1,actor);
  }
  const providerDisputes=await call("providerA","org-a","/api/home-services/disputes");
  assert.equal(providerDisputes.response.status,200);
  assert.equal(providerDisputes.payload.items.length,0,"provider without accepted assignment cannot see client dispute");
  const tenantBDisputes=await call("managerB","org-b","/api/home-services/disputes");
  assert.equal(tenantBDisputes.response.status,200);
  assert.equal(tenantBDisputes.payload.items.length,0);

  const investigating=await call("managerA","org-a","/api/home-services/disputes/"+disputeId+"/resolve","POST",{status:"INVESTIGATING"});
  assert.equal(investigating.response.status,200);
  const finalResolution=await call("managerA","org-a","/api/home-services/disputes/"+disputeId+"/resolve","POST",{status:"RESOLVED",resolution_object_key:"private/disputes/unverified-resolution"});
  assert.equal(finalResolution.response.status,503);
  assert.equal(finalResolution.payload.error,"SECURE_EVIDENCE_PIPELINE_NOT_READY");
  assert.equal(database.prepare("SELECT status FROM home_service_disputes WHERE organization_id='org-a' AND id=?").get(disputeId).status,"INVESTIGATING");

  // Exercise the real scan orchestrator against this disposable SQLite D1 adapter
  // and a private in-memory R2/scanner contract. This is not hosted D1/R2/ClamAV E2E.
  const scanObjects=new Map();
  const scanBucket={
    head:async key=>{const item=scanObjects.get(key);return item?{etag:item.etag,size:item.bytes.byteLength}:null;},
    get:async key=>{
      const item=scanObjects.get(key);
      if(!item)return null;
      return {
        etag:item.etag,size:item.bytes.byteLength,
        body:new ReadableStream({start(controller){controller.enqueue(item.bytes);controller.close();}})
      };
    }
  };
  async function seedScanIntent(label,expiresAt="2099-01-01T00:00:00.000Z"){
    const intentId="intent-scan-"+label,objectId="object-scan-"+label;
    const bytes=new TextEncoder().encode("safe-evidence-"+label);
    const digest=createHash("sha256").update(bytes).digest("hex");
    const objectKey="quarantine/org-a/"+intentId+"/"+objectId;
    const etag="immutable-etag-"+label;
    database.prepare("INSERT INTO home_service_evidence_intents(id,organization_id,request_id,subject_type,provider_user_id,provider_check_type,evidence_type,declared_mime,max_bytes,expected_sha256,upload_token_hash,expires_at,created_by_user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(intentId,"org-a",requestId,"PROVIDER_CHECK","provider-a","SKILL","SKILL","application/pdf",1024,digest,tokenHash(randomUUID()+randomUUID()),expiresAt,"manager-a");
    database.prepare("INSERT INTO home_service_evidence_objects(id,organization_id,intent_id,object_key,byte_size,declared_mime,etag) VALUES(?,?,?,?,?,?,?)")
      .run(objectId,"org-a",intentId,objectKey,bytes.byteLength,"application/pdf",etag);
    database.prepare("UPDATE home_service_evidence_intents SET status='UPLOADED',updated_by_user_id='manager-a' WHERE id=?").run(intentId);
    scanObjects.set(objectKey,{bytes,etag});
    return {intentId,objectId,objectKey,bytes,digest};
  }
  function scannerEnv(fetch){
    return {
      DB:env.DB,
      HOME_SERVICE_EVIDENCE:scanBucket,
      HOME_SERVICE_EVIDENCE_SCANNER:{fetch},
      HOME_SERVICE_SCANNER_ATTESTATION_KEY:SCANNER_TEST_KEY
    };
  }
  const cleanFixture=await seedScanIntent("clean");
  let cleanScannerCalls=0;
  const cleanEnv=scannerEnv(async(_url,init)=>{
    cleanScannerCalls++;
    const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
    const attestation=await signedScannerAttestation({
      organizationId:"org-a",intentId:cleanFixture.intentId,objectId:cleanFixture.objectId,
      bytes:scannedBytes,mime:"application/pdf"
    });
    return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
  });
  const cleanScan=await scanAndPromoteHomeServiceEvidence({env:cleanEnv,organizationId:"org-a",intentId:cleanFixture.intentId});
  assert.equal(cleanScan.ok,true,JSON.stringify(cleanScan));
  assert.equal(cleanScan.status,"VERIFIED");
  assert.equal(cleanScannerCalls,1);
  const cleanRow=database.prepare("SELECT i.status AS intent_status,o.status AS object_status,o.scan_status,o.scan_attempt_count,o.scan_lease_token_hash,o.etag FROM home_service_evidence_intents i JOIN home_service_evidence_objects o ON o.organization_id=i.organization_id AND o.intent_id=i.id WHERE i.organization_id=? AND i.id=?").get("org-a",cleanFixture.intentId);
  assert.equal(cleanRow.intent_status,"VERIFIED");
  assert.equal(cleanRow.object_status,"VERIFIED");
  assert.equal(cleanRow.scan_status,"CLEAN");
  assert.equal(cleanRow.scan_attempt_count,1);
  assert.equal(cleanRow.scan_lease_token_hash,null);
  assert.equal(cleanRow.etag,"immutable-etag-clean");
  const cleanReplay=await scanAndPromoteHomeServiceEvidence({env:cleanEnv,organizationId:"org-a",intentId:cleanFixture.intentId});
  assert.equal(cleanReplay.ok,true);
  assert.equal(cleanReplay.idempotent,true);

  // Exercise the authenticated HTTP scan route, not only the internal helper.
  const scanRouteEnv={...cleanEnv,APP_ENV:"preview",BELYBUZ_HOME_SERVICES_ENABLED:"true"};
  const managerScanReplay=await call("managerA","org-a","/api/home-services/evidence-intents/"+cleanFixture.intentId+"/scan","POST",{}, {},scanRouteEnv);
  assert.equal(managerScanReplay.response.status,200,JSON.stringify(managerScanReplay.payload));
  assert.equal(managerScanReplay.payload.status,"VERIFIED");
  assert.equal(managerScanReplay.payload.idempotent,true);
  const providerCannotScanAnotherActorIntent=await call("providerA","org-a","/api/home-services/evidence-intents/"+cleanFixture.intentId+"/scan","POST",{}, {},scanRouteEnv);
  assert.equal(providerCannotScanAnotherActorIntent.response.status,403);
  assert.equal(providerCannotScanAnotherActorIntent.payload.error,"EVIDENCE_SCAN_ACCESS_DENIED");
  const clientCannotScanAnotherActorIntent=await call("clientA","org-a","/api/home-services/evidence-intents/"+cleanFixture.intentId+"/scan","POST",{}, {},scanRouteEnv);
  assert.equal(clientCannotScanAnotherActorIntent.response.status,403);
  const otherTenantCannotDiscoverScanIntent=await call("managerB","org-b","/api/home-services/evidence-intents/"+cleanFixture.intentId+"/scan","POST",{}, {},scanRouteEnv);
  assert.equal(otherTenantCannotDiscoverScanIntent.response.status,404);
  const scanMethodGuard=await call("managerA","org-a","/api/home-services/evidence-intents/"+cleanFixture.intentId+"/scan","GET",undefined,{},scanRouteEnv);
  assert.equal(scanMethodGuard.response.status,405);

  const rejectedRouteFixture=await seedScanIntent("route-malicious");
  const rejectedRouteEnv=scannerEnv(async(_url,init)=>{
    const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
    const attestation=await signedScannerAttestation({
      organizationId:"org-a",intentId:rejectedRouteFixture.intentId,objectId:rejectedRouteFixture.objectId,
      bytes:scannedBytes,mime:"application/pdf",verdict:"MALICIOUS"
    });
    return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
  });
  const rejectedRoute=await call("managerA","org-a","/api/home-services/evidence-intents/"+rejectedRouteFixture.intentId+"/scan","POST",{}, {},{...rejectedRouteEnv,APP_ENV:"preview",BELYBUZ_HOME_SERVICES_ENABLED:"true"});
  assert.equal(rejectedRoute.response.status,422,JSON.stringify(rejectedRoute.payload));
  assert.equal(rejectedRoute.payload.ok,false);
  assert.equal(rejectedRoute.payload.status,"REJECTED");
  assert.equal(rejectedRoute.payload.code,"HOME_SERVICE_EVIDENCE_MALICIOUS");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",rejectedRouteFixture.intentId).status,"REJECTED");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?").get("org-a",rejectedRouteFixture.intentId).status,"REJECTED");

  const missingScannerFixture=await seedScanIntent("route-missing-scanner");
  const noScannerEnv={...scanRouteEnv};
  delete noScannerEnv.HOME_SERVICE_EVIDENCE_SCANNER;
  const unavailableScan=await call("managerA","org-a","/api/home-services/evidence-intents/"+missingScannerFixture.intentId+"/scan","POST",{}, {},noScannerEnv);
  assert.equal(unavailableScan.response.status,503,JSON.stringify(unavailableScan.payload));
  assert.equal(unavailableScan.payload.code,"HOME_SERVICE_SCANNER_UNAVAILABLE");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",missingScannerFixture.intentId).status,"UPLOADED");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_objects WHERE organization_id=? AND intent_id=?").get("org-a",missingScannerFixture.intentId).status,"QUARANTINED");



  const retryFixture=await seedScanIntent("retry");
  let retryScannerCalls=0;
  const retryEnv=scannerEnv(async(_url,init)=>{
    retryScannerCalls++;
    if(retryScannerCalls===1) throw new Error("simulated scanner transport interruption");
    const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
    const attestation=await signedScannerAttestation({
      organizationId:"org-a",intentId:retryFixture.intentId,objectId:retryFixture.objectId,
      bytes:scannedBytes,mime:"application/pdf"
    });
    return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
  });
  const interrupted=await scanAndPromoteHomeServiceEvidence({env:retryEnv,organizationId:"org-a",intentId:retryFixture.intentId});
  assert.equal(interrupted.ok,false);
  assert.equal(interrupted.code,"HOME_SERVICE_SCANNER_UNAVAILABLE");
  const retryState=database.prepare("SELECT status,scan_attempt_count,scan_lease_token_hash FROM home_service_evidence_objects WHERE organization_id=? AND id=?").get("org-a",retryFixture.objectId);
  assert.equal(retryState.status,"SCANNING");
  assert.equal(retryState.scan_attempt_count,1);
  assert.equal(retryState.scan_lease_token_hash,null);
  const retried=await scanAndPromoteHomeServiceEvidence({env:retryEnv,organizationId:"org-a",intentId:retryFixture.intentId});
  assert.equal(retried.ok,true,JSON.stringify(retried));
  assert.equal(retryScannerCalls,2);
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",retryFixture.intentId).status,"VERIFIED");
  assert.equal(database.prepare("SELECT scan_attempt_count FROM home_service_evidence_objects WHERE organization_id=? AND id=?").get("org-a",retryFixture.objectId).scan_attempt_count,2);

  const raceFixture=await seedScanIntent("race");
  let raceScannerCalls=0;
  const raceEnv=scannerEnv(async(_url,init)=>{
    raceScannerCalls++;
    await new Promise(resolve=>setTimeout(resolve,30));
    const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
    const attestation=await signedScannerAttestation({
      organizationId:"org-a",intentId:raceFixture.intentId,objectId:raceFixture.objectId,
      bytes:scannedBytes,mime:"application/pdf"
    });
    return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
  });
  const raceResults=await Promise.all([
    scanAndPromoteHomeServiceEvidence({env:raceEnv,organizationId:"org-a",intentId:raceFixture.intentId}),
    scanAndPromoteHomeServiceEvidence({env:raceEnv,organizationId:"org-a",intentId:raceFixture.intentId})
  ]);
  assert.equal(raceScannerCalls,1,"only the lease owner may call the scanner");
  assert.equal(raceResults.filter(x=>x.ok).length,1);
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_intents WHERE organization_id=? AND id=?").get("org-a",raceFixture.intentId).status,"VERIFIED");

  const maliciousFixture=await seedScanIntent("malicious");
  const maliciousEnv=scannerEnv(async(_url,init)=>{
    const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
    const attestation=await signedScannerAttestation({
      organizationId:"org-a",intentId:maliciousFixture.intentId,objectId:maliciousFixture.objectId,
      bytes:scannedBytes,mime:"application/pdf",verdict:"MALICIOUS"
    });
    return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
  });
  const maliciousScan=await scanAndPromoteHomeServiceEvidence({env:maliciousEnv,organizationId:"org-a",intentId:maliciousFixture.intentId});
  assert.equal(maliciousScan.ok,false);
  assert.equal(maliciousScan.status,"REJECTED");
  assert.equal(maliciousScan.code,"HOME_SERVICE_EVIDENCE_MALICIOUS");
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_objects WHERE organization_id=? AND id=?").get("org-a",maliciousFixture.objectId).status,"REJECTED");

  const changedFixture=await seedScanIntent("etag-change");
  let headCalls=0,changedScannerCalls=0;
  const changedEnv={
    ...scannerEnv(async(_url,init)=>{
      changedScannerCalls++;
      const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
      const attestation=await signedScannerAttestation({
        organizationId:"org-a",intentId:changedFixture.intentId,objectId:changedFixture.objectId,
        bytes:scannedBytes,mime:"application/pdf"
      });
      return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
    }),
    HOME_SERVICE_EVIDENCE:{
      ...scanBucket,
      head:async key=>{
        const item=scanObjects.get(key);
        headCalls++;
        return item?{etag:headCalls===1?item.etag:"changed-etag-after-scan",size:item.bytes.byteLength}:null;
      }
    }
  };
  const changedScan=await scanAndPromoteHomeServiceEvidence({env:changedEnv,organizationId:"org-a",intentId:changedFixture.intentId});
  assert.equal(changedScan.ok,false);
  assert.equal(changedScan.code,"HOME_SERVICE_EVIDENCE_OBJECT_CHANGED");
  assert.equal(changedScannerCalls,1);
  const changedState=database.prepare("SELECT status,scan_lease_token_hash FROM home_service_evidence_objects WHERE organization_id=? AND id=?").get("org-a",changedFixture.objectId);
  assert.equal(changedState.status,"SCANNING");
  assert.equal(changedState.scan_lease_token_hash,null);

  // Expiry can occur after a scanner lease is acquired but before the
  // signed verdict is promoted. The database guard must roll back promotion;
  // the lease is released and a later retry reports the expired intent.
  const scanStartedAt=Date.now();
  const expiringScanFixture=await seedScanIntent(
    "expires-during-scan",new Date(scanStartedAt+3000).toISOString()
  );
  let expiringScanCalls=0;
  const expiringScanEnv=scannerEnv(async(_url,init)=>{
    expiringScanCalls++;
    const scannedBytes=new Uint8Array(await new Response(init.body).arrayBuffer());
    await new Promise(resolve=>setTimeout(resolve,3500));
    const attestation=await signedScannerAttestation({
      organizationId:"org-a",intentId:expiringScanFixture.intentId,objectId:expiringScanFixture.objectId,
      bytes:scannedBytes,mime:"application/pdf",now:scanStartedAt
    });
    return new Response(JSON.stringify(attestation),{status:200,headers:{"content-type":"application/json"}});
  });
  const expiringScan=await scanAndPromoteHomeServiceEvidence({
    env:expiringScanEnv,organizationId:"org-a",intentId:expiringScanFixture.intentId,
    now:scanStartedAt
  });
  assert.equal(expiringScan.ok,false);
  assert.equal(expiringScan.code,"HOME_SERVICE_EVIDENCE_PROMOTION_FAILED");
  assert.equal(expiringScanCalls,1);
  const expiredScanState=database.prepare(
    "SELECT i.status AS intent_status,o.status AS object_status,o.scan_lease_token_hash FROM home_service_evidence_intents i JOIN home_service_evidence_objects o ON o.organization_id=i.organization_id AND o.intent_id=i.id WHERE i.organization_id=? AND i.id=?"
  ).get("org-a",expiringScanFixture.intentId);
  assert.equal(expiredScanState.intent_status,"SCANNING");
  assert.equal(expiredScanState.object_status,"SCANNING");
  assert.equal(expiredScanState.scan_lease_token_hash,null);
  const expiredScanRetry=await scanAndPromoteHomeServiceEvidence({
    env:expiringScanEnv,organizationId:"org-a",intentId:expiringScanFixture.intentId
  });
  assert.equal(expiredScanRetry.code,"HOME_SERVICE_EVIDENCE_INTENT_EXPIRED");
  assert.equal(expiringScanCalls,1,"expired intent must never be scanned again");

  const events=Object.fromEntries(database.prepare("SELECT event_type,COUNT(*) AS n FROM home_service_events WHERE organization_id='org-a' GROUP BY event_type").all().map(row=>[row.event_type,Number(row.n)]));
  for(const event of ["SAFETY_REVIEW_CLEARED","QUOTE_ISSUED","QUOTE_ACCEPTED"]) assert.equal(events[event],2,event);
  for(const event of ["DISPUTE_OPENED","DISPUTE_INVESTIGATING"]) assert.equal(events[event],1,event);
  for(const event of ["PROVIDER_ASSIGNMENT_PROPOSED","PROVIDER_ASSIGNMENT_ACCEPTED","VISIT_COMPLETED","VISIT_EVIDENCE_RECORDED","DISPUTE_RESOLVED","DISPUTE_CLOSED"]) assert.equal(events[event]||0,0,event);
  assert.equal(events.REQUEST_SUBMITTED,3);
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_provider_check_events WHERE organization_id='org-a'").get().n),4);
  assert.equal(database.prepare("PRAGMA foreign_key_check").all().length,0);

  // Retention planning is read-only and must exclude verified/consumed evidence,
  // active scanner leases, and objects already referenced by provider checks.
  const auditCountBeforePlan=Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_evidence_audit_events").get().n);
  const retentionNow=Date.now()+16*60*1000;
  const plan=await planExpiredHomeServiceEvidencePurge({
    db:env.DB,organizationId:"org-a",
    eligibleBefore:new Date(retentionNow).toISOString(),
    now:retentionNow,limit:100
  });
  assert.equal(plan.ok,true,JSON.stringify(plan));
  assert.equal(plan.read_only,true);
  assert.equal(plan.action,"R2_DELETE_ONLY_AFTER_ETAG_RECHECK_KEEP_D1_TOMBSTONE");
  assert.ok(plan.candidates.some(item=>item.intent_id===expiringIntent.payload.intent.id));
  assert.ok(plan.candidates.some(item=>item.intent_id===expiringScanFixture.intentId),
    "expired in-flight scan with released lease remains eligible for read-only retention planning");
  assert.ok(plan.candidates.every(item=>item.object_status!=="VERIFIED"));
  assert.ok(plan.candidates.every(item=>item.preserve_d1_object_and_audit_rows===true));
  assert.ok(plan.candidates.every(item=>item.deletion_requires_fresh_head_match===true));
  assert.equal(Number(database.prepare("SELECT COUNT(*) AS n FROM home_service_evidence_audit_events").get().n),auditCountBeforePlan);
  assert.equal(database.prepare("SELECT status FROM home_service_evidence_objects WHERE organization_id='org-a' AND intent_id=?").get(expiringIntent.payload.intent.id).status,"QUARANTINED");
  const invalidRetentionPlan=await planExpiredHomeServiceEvidencePurge({
    db:env.DB,organizationId:"org-a",eligibleBefore:"not-a-date",now:Date.now()
  });
  assert.equal(invalidRetentionPlan.ok,false);
  assert.equal(invalidRetentionPlan.status,400);
});


test("scanner attestation verifier rejects forged, stale, cross-tenant and malformed verdicts",async()=>{
  const now=Date.now();
  const bytes=new TextEncoder().encode("scanner-verifier-negative-corpus");
  const digest=createHash("sha256").update(bytes).digest("hex");
  const base=await signedScannerAttestation({
    organizationId:"org-a",intentId:"intent-a",objectId:"object-a",
    bytes,mime:"application/pdf",now
  });
  const expected={
    organizationId:"org-a",intentId:"intent-a",objectId:"object-a",
    declaredMime:"application/pdf",expectedSha256:digest,sizeBytes:bytes.byteLength
  };
  const valid=await verifyHomeServiceScannerAttestation({attestation:base,key:SCANNER_TEST_KEY,expected,now});
  assert.equal(valid.ok,true);

  const invalidSignature={...base,signature:"A".repeat(43)};
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:invalidSignature,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_SCANNER_ATTESTATION_INVALID");

  const tamperedPayload={...base,scanner_name:"attacker-controlled-scanner"};
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:tamperedPayload,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_SCANNER_ATTESTATION_INVALID");

  const crossTenant=await verifyHomeServiceScannerAttestation({
    attestation:base,key:SCANNER_TEST_KEY,expected:{...expected,organizationId:"org-b"},now
  });
  assert.equal(crossTenant.code,"HOME_SERVICE_SCANNER_RESOURCE_MISMATCH");

  const checksumMismatch=await verifyHomeServiceScannerAttestation({
    attestation:base,key:SCANNER_TEST_KEY,expected:{...expected,expectedSha256:"0".repeat(64)},now
  });
  assert.equal(checksumMismatch.code,"HOME_SERVICE_EVIDENCE_CHECKSUM_MISMATCH");

  const sizeMismatch=await verifyHomeServiceScannerAttestation({
    attestation:{...base,size_bytes:base.size_bytes+1},key:SCANNER_TEST_KEY,expected,now
  });
  assert.equal(sizeMismatch.code,"HOME_SERVICE_SCANNER_SIZE_MISMATCH");

  const staleDatabase=await resignScannerAttestation({
    ...base,signature_database_updated_at:new Date(now-25*60*60*1000).toISOString()
  });
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:staleDatabase,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_SCANNER_SIGNATURE_DATABASE_STALE");

  const staleScan=await signedScannerAttestation({
    organizationId:"org-a",intentId:"intent-a",objectId:"object-a",
    bytes,mime:"application/pdf",now:now-11*60*1000
  });
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:staleScan,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_SCANNER_ATTESTATION_STALE");

  const futureScan=await signedScannerAttestation({
    organizationId:"org-a",intentId:"intent-a",objectId:"object-a",
    bytes,mime:"application/pdf",now:now+2*60*1000
  });
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:futureScan,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_SCANNER_ATTESTATION_STALE");

  const mimeSpoof=await signedScannerAttestation({
    organizationId:"org-a",intentId:"intent-a",objectId:"object-a",
    bytes,mime:"text/plain",now
  });
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:mimeSpoof,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_EVIDENCE_MIME_MISMATCH");

  const unknownVerdict=await signedScannerAttestation({
    organizationId:"org-a",intentId:"intent-a",objectId:"object-a",
    bytes,mime:"application/pdf",verdict:"UNKNOWN",now
  });
  assert.equal((await verifyHomeServiceScannerAttestation({attestation:unknownVerdict,key:SCANNER_TEST_KEY,expected,now})).code,"HOME_SERVICE_SCANNER_VERDICT_UNKNOWN");

  const unsupportedProtocol=await verifyHomeServiceScannerAttestation({
    attestation:{...base,protocol_version:2},key:SCANNER_TEST_KEY,expected,now
  });
  assert.equal(unsupportedProtocol.code,"HOME_SERVICE_SCANNER_PROTOCOL_UNSUPPORTED");
});

test("Home Services operational list endpoints expose bounded offset pagination",async()=>{
  const source=await readFile(new URL("../src/index.js",import.meta.url),"utf8");
  const operations=source.slice(source.indexOf("export async function homeServicesProviderOperations"));
  assert.match(operations,/pageSize=limitRaw===null\?50:Number\(limitRaw\)/);
  assert.match(operations,/pageSize>100/);
  assert.match(operations,/!Number\.isSafeInteger\(pageOffset\)\|\|pageOffset<0/);
  assert.match(operations,/has_more:hasMore,next_offset:hasMore\?pageOffset\+pageSize:null/);
  for(const [name,sql] of [
    ["provider assignments",/ORDER BY a\.proposed_at DESC,a\.id DESC LIMIT \? OFFSET \?/],
    ["disputes",/ORDER BY d\.created_at DESC,d\.id DESC LIMIT \? OFFSET \?/],
    ["visits",/ORDER BY v\.scheduled_start_at DESC,v\.id DESC LIMIT \? OFFSET \?/],
    ["provider checks",/ORDER BY check_type,scope_code,COALESCE\(checked_at,created_at\) DESC,created_at DESC,id DESC LIMIT \? OFFSET \?/]
  ]) assert.match(operations,sql,name+" must use a stable bounded page query");
  assert.ok(operations.includes(".bind(...values,pageSize+1,pageOffset).all()"));
});


test("Home Services operational list handlers return complete bounded pages and reject invalid limits",async()=>{
  const rows=Array.from({length:5},(_,i)=>({id:"row-"+i}));
  async function invoke(path,role,limit=2,offset=0){
    let calls=0;
    const db={
      prepare(sql){
        const statement={values:[],bind(...values){this.values=values;return this;},
          async all(){
            calls++;
            if(sql.includes("FROM organization_memberships m JOIN organizations o")){
              return {results:[{organization_id:"org-a",membership_role:role}]};
            }
            const pageLimit=this.values.at(-2),pageOffset=this.values.at(-1);
            return {results:rows.slice(pageOffset,pageOffset+pageLimit)};
          },
          async first(){return {allowed:1};}
        };
        return statement;
      }
    };
    const request=new Request("https://api.example.test"+path+"?limit="+limit+"&offset="+offset,{
      headers:{"x-organization-id":"org-a"}
    });
    const response=await homeServicesProviderOperations(request,{DB:db},async()=>({user:{id:role==="PROVIDER"?"provider-a":"manager-a"}}));
    return {response,payload:await response.json(),calls};
  }
  for(const [path,role] of [
    ["/api/home-services/providers/me/assignments","PROVIDER"],
    ["/api/home-services/visits","MANAGER"],
    ["/api/home-services/disputes","MANAGER"],
    ["/api/home-services/providers/provider-a/checks","MANAGER"]
  ]){
    const first=await invoke(path,role,2,0);
    assert.equal(first.response.status,200,path);
    assert.deepEqual(first.payload.items.map(x=>x.id),["row-0","row-1"],path);
    assert.deepEqual(first.payload.pagination,{limit:2,offset:0,returned:2,has_more:true,next_offset:2},path);
    const second=await invoke(path,role,2,2);
    assert.deepEqual(second.payload.items.map(x=>x.id),["row-2","row-3"],path);
    assert.equal(second.payload.pagination.has_more,true,path);
    const last=await invoke(path,role,2,4);
    assert.deepEqual(last.payload.items.map(x=>x.id),["row-4"],path);
    assert.deepEqual(last.payload.pagination,{limit:2,offset:4,returned:1,has_more:false,next_offset:null},path);
    const invalid=await invoke(path,role,101,0);
    assert.equal(invalid.response.status,400,path);
    assert.equal(invalid.payload.error,"INVALID_PAGINATION",path);
  }
});


test("Home Services request-assignment and quote histories use bounded pagination",async()=>{
  const rows=Array.from({length:5},(_,i)=>({id:"history-"+i}));
  async function fakeDb(role){
    return {
      prepare(sql){
        const statement={values:[],bind(...values){this.values=values;return this;},
          async all(){
            if(sql.includes("FROM organization_memberships m JOIN organizations o")) return {results:[{organization_id:"org-a",membership_role:role}]};
            const pageLimit=this.values.at(-2),pageOffset=this.values.at(-1);
            return {results:rows.slice(pageOffset,pageOffset+pageLimit)};
          },
          async first(){return {allowed:1};}
        };
        return statement;
      }
    };
  }
  for(const [path,invoke] of [
    ["/api/home-services/requests/request-a/assignments",(request,db)=>homeServicesProviderOperations(request,{DB:db},async()=>({user:{id:"manager-a"}}))],
    ["/api/home-services/requests/request-a/quotes",(request,db)=>homeServicesQuotes(request,{DB:db},async()=>({user:{id:"manager-a"}}))]
  ]){
    const call=async(offset,limit=2)=>{
      const db=await fakeDb("MANAGER");
      const request=new Request("https://api.example.test"+path+"?limit="+limit+"&offset="+offset,{headers:{"x-organization-id":"org-a"}});
      const response=await invoke(request,db);
      return {response,payload:await response.json()};
    };
    const first=await call(0);
    assert.equal(first.response.status,200,path);
    assert.deepEqual(first.payload.items.map(x=>x.id),["history-0","history-1"],path);
    assert.equal(first.payload.pagination.next_offset,2,path);
    const middle=await call(2);
    assert.deepEqual(middle.payload.items.map(x=>x.id),["history-2","history-3"],path);
    const last=await call(4);
    assert.deepEqual(last.payload.items.map(x=>x.id),["history-4"],path);
    assert.equal(last.payload.pagination.has_more,false,path);
    const invalid=await call(0,101);
    assert.equal(invalid.response.status,400,path);
    assert.equal(invalid.payload.error,"INVALID_PAGINATION",path);
  }
});
