import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { readFile } from "node:fs/promises";

const source=await readFile(new URL("../src/index.js",import.meta.url),"utf8");
function between(start,end){const a=source.indexOf(start);const b=source.indexOf(end,a);assert.notEqual(a,-1,start);assert.notEqual(b,-1,end);return source.slice(a,b);}
const intake=between("async function createOperationalCase(request, env) {","async function getTableColumns(env, table) {");
const persistence=between("async function createOperationalCaseRecord(env, input, scope, source, actorRole, actorId) {","async function createOperationalCase(request, env) {");
const complaints=between("async function complaintCreate(request, env) {","async function setPhase(request, env) {");
const outbox=between("async function processActionOutbox(request, env) {","async function validateStoredOperationalCaseScope(env, c) {");
const scopeValidation=between("async function validateStoredOperationalCaseScope(env, c) {","async function executeOperationalCase(env, caseId, approverId=null, automatic=false) {");
const approval=between("async function executeOperationalCase(env, caseId, approverId=null, automatic=false) {","async function approveOperationalCase(request, env) {");
const businessActions=between("async function executeCaseBusinessAction(env, c, rec, actorId=null, automatic=false) {","async function processActionOutbox(request, env) {");
const execution=between("async function operationalExecute(request, env) {","async function scoreClients(request, env) {");
const safetyPreflight=source.slice(source.indexOf("const __procheliaProductionSafetyHandle = handle;"),source.indexOf("return __procheliaProductionSafetyHandle(request,env);",source.indexOf("const __procheliaProductionSafetyHandle = handle;")));

test("direct operational case intake and approval are blocked before middleware until tenant ownership exists",()=>{
  assert.match(safetyPreflight,/CASE_SCOPE_NOT_READY/);
  assert.match(safetyPreflight,/CASE_APPROVAL_SCOPE_NOT_READY/);
  assert.match(safetyPreflight,/write_enabled:false/);
  assert.ok(safetyPreflight.indexOf("CASE_SCOPE_NOT_READY") < safetyPreflight.indexOf("securityOriginAllowed"));
  assert.ok(safetyPreflight.indexOf("CASE_SCOPE_NOT_READY") < safetyPreflight.indexOf("productionRateLimit"));
  assert.doesNotMatch(intake,/executeOperationalCase\(/);
});
test("case containment path normalizer is bounded and fail-closed",()=>{
  assert.match(source,/function normalizeCaseContainmentPath\(pathname\)/);
  assert.match(source,/decodeURIComponent\(value\)/);
  assert.match(source,/pass<4/);
  assert.match(source,/INVALID_PATH_ENCODING/);
});
test("case persistence is always OPEN and requires manager approval",()=>{
  assert.match(persistence,/rec\.mode='MANAGER_APPROVAL'/);
  assert.match(persistence,/\.bind\(id,input\.caseType,source,phase,priority,'OPEN',rec\.mode/);
  assert.match(persistence,/1\)\.run\(\)/);
  assert.doesNotMatch(persistence,/executeOperationalCase\(/);
});
test("complaint intake uses validated internal helper, not a spoofable Request",()=>{
  assert.match(complaints,/createOperationalCaseRecord\(env,caseValidation\.normalized,complaintScope,'COMPLAINT'/);
  assert.match(complaints,/persistComplaintCaseLink/);
  assert.doesNotMatch(complaints,/fakeReq|new Request\(/);
});
test("stored scope is revalidated before approval and execution",()=>{
  assert.match(scopeValidation,/CASE_MISSION_SCOPE_INTEGRITY_FAILED/);
  assert.match(scopeValidation,/CASE_CLIENT_SCOPE_INVALID/);
  assert.match(scopeValidation,/CASE_INTERVENANT_SCOPE_INVALID/);
  assert.match(scopeValidation,/CASE_COMPANY_SCOPE_INVALID/);
  assert.ok(scopeValidation.includes('WHERE id=? AND status=?'));
  assert.match(approval,/validateStoredOperationalCaseScope\(env,c\)/);
  assert.match(approval,/CASE_ALREADY_CLOSED/);
});
test("operational execution rejects caller actions and restricts stored actions",()=>{
  assert.ok(execution.includes("Object.prototype.hasOwnProperty.call(b,'actions')"));
  assert.match(execution,/validateStoredOperationalCaseScope\(env,c\)/);
  assert.match(execution,/NO_SERVER_APPROVED_ACTIONS/);
  assert.match(execution,/ACTION_TYPE_NOT_ALLOWED/);
  assert.match(execution,/!==['"]NOTIFY/);
  assert.match(execution,/ACTION_TARGET_SCOPE_MISMATCH/);
  assert.match(execution,/ACTION_PAYLOAD_FIELD_NOT_ALLOWED/);
  assert.match(execution,/All action schemas and targets are checked before the first side effect/);
});
test("outbox processor never marks unexecuted actions complete",()=>{
  assert.match(outbox,/NO_SAFE_EXECUTOR_IMPLEMENTED/);
  assert.match(outbox,/WAITING_PROVIDER/);
  assert.doesNotMatch(outbox,/status='COMPLETED'/);
});


test("legacy replacement and reschedule context cannot directly mutate missions",()=>{
  assert.doesNotMatch(businessActions,/UPDATE missions SET/);
  assert.match(businessActions,/enqueueAction\(env,c\.id,'ASSIGN_REPLACEMENT'/);
  assert.match(businessActions,/enqueueAction\(env,c\.id,'RESCHEDULE_MISSION'/);
  assert.match(businessActions,/MANUAL_PROVIDER_VALIDATION_REQUIRED/);
});
test("queued operational effects remain pending instead of falsely resolving cases",()=>{
  assert.match(approval,/caseStatus==='WAITING_PROVIDER'/);
  assert.match(approval,/operationalCaseActionsPending\(businessResults\)/);
  assert.match(approval,/finalStatus=pending\?'WAITING_PROVIDER':'RESOLVED'/);
  assert.match(approval,/status,payload_json,result_json,completed_at/);
  assert.match(approval,/pending\?null:new Date\(\)\.toISOString\(\)/);
});

test("direct POST case creation and approval return 503 before any D1 statement across path aliases",async()=>{
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async all(){return {results:[]};},async first(){return null;},async run(){return {success:true};}};}}};
  const paths=["/api/cases","/api/cases/","/api//cases","/api/%63ases","/api/%2563ases","/api/cases?x=ignored","/api/unsafe/../cases","/api/cases/approve","/api/cases/approve/","/api//cases/approve","/api/%63ases/approve"];
  for(const path of paths){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({case_type:"absence_intervenant",impact_level:"LOW",mission_id:"foreign",client_id:"foreign",company_id:"foreign",intervenant_id:"foreign"})}),env);
    assert.equal(response.status,503,path);
    const payload=await response.json();
    assert.equal(payload.write_enabled,false,path);
    assert.ok(["CASE_SCOPE_NOT_READY","CASE_APPROVAL_SCOPE_NOT_READY"].includes(payload.error),path);
  }
  assert.equal(statements.length,0,"case intake/approval containment must precede D1, schema, auth or rate-limit queries");
});
test("unsupported mutating verbs on case creation and approval return 405 before D1",async()=>{
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async all(){return {results:[]};},async first(){return null;},async run(){return {success:true};}};}}};
  for(const path of ["/api/cases","/api/cases/","/api/cases/approve","/api/cases/approve/","/api/%63ases/approve"]){
    for(const method of ["PUT","PATCH","DELETE"]){
      const response=await worker.fetch(new Request("https://example.test"+path,{method,headers:{"content-type":"application/json"},body:"{}"}),env);
      assert.equal(response.status,405,method+" "+path);
      assert.equal(response.headers.get("allow"),"POST");
      assert.equal((await response.json()).error,"METHOD_NOT_ALLOWED");
    }
  }
  assert.equal(statements.length,0,"unsupported methods must not touch D1");
});
test("case journal global and operational-case reads fail closed before D1 until tenant read scope exists",async()=>{
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async all(){return {results:[]};},async first(){return null;},async run(){return {success:true};}};}}};
  const paths=["/api/journal","/api/journal?type=operational_cases","/api/journal?type=operational_cases&limit=1","/api//journal?type=operational_cases","/api/%6aournal?type=operational_cases","/api/unsafe/../journal?type=operational_cases"];
  for(const path of paths){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"GET"}),env);
    assert.equal(response.status,503,path);
    const payload=await response.json();
    assert.equal(payload.read_enabled,false,path);
    assert.equal(payload.error,"CASE_READ_SCOPE_NOT_READY",path);
  }
  assert.equal(statements.length,0,"global journal and operational case reads must not reach D1 until tenant read authorization exists");
});

test("malformed and over-encoded mutating case paths fail before D1",async()=>{
  const statements=[];
  const env={DB:{prepare(sql){statements.push(sql);return {bind(){return this;},async all(){return {results:[]};},async first(){return null;},async run(){return {success:true};}};}}};
  for(const path of ["/api/%ZZcases","/api/%2525252563ases"]){
    const response=await worker.fetch(new Request("https://example.test"+path,{method:"POST",headers:{"content-type":"application/json"},body:"{}"}),env);
    assert.equal(response.status,400,path);
    assert.equal((await response.json()).error,"INVALID_PATH_ENCODING",path);
  }
  assert.equal(statements.length,0,"malformed paths must not invoke D1");
});
