import test from "node:test";
import assert from "node:assert/strict";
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
const approval=between("async function approveOperationalCase(request, env) {","async function getOperationsDashboard(request, env) {");

test("public operational case intake is manager-only and bounded JSON",()=>{
  assert.match(intake,/requireAuthRole\(request,env,\['gerante'\]\)/);
  assert.match(intake,/readBoundedJson\(request,8192\)/);
  assert.match(intake,/validateOperationalCaseInput/);
  assert.match(intake,/resolveOperationalCaseScope/);
  assert.match(intake,/MISSION_SCOPE_SCHEMA_UNAVAILABLE/);
  assert.doesNotMatch(intake,/executeOperationalCase\(/);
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


test("case approval persists a snapshot-bound single-use claim before execution",()=>{
  assert.match(approval,/readBoundedJson\(request,4096\)/);
  assert.match(approval,/claimOperationalCaseApproval\(env\.DB,c,gate\.auth\.user\.id\)/);
  assert.match(approval,/operationalCaseApprovalSnapshot\(claimedCase\)/);
  assert.match(approval,/CASE_APPROVAL_ALREADY_CLAIMED_OR_CHANGED/);
  assert.match(approval,/finalizeOperationalCaseApproval/);
  assert.doesNotMatch(approval,/executeOperationalCase\(env,body\.case_id/);
});
