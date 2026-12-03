import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source=readFileSync(new URL("../src/index.js",import.meta.url),"utf8");
function section(name,next){
  const start=source.indexOf(`async function ${name}(`);
  const asyncEnd=source.indexOf(`\nasync function ${next}(`,start+1);
  const syncEnd=source.indexOf(`\nfunction ${next}(`,start+1);
  const end=asyncEnd===-1?syncEnd:(syncEnd===-1?asyncEnd:Math.min(asyncEnd,syncEnd));
  assert.notEqual(start,-1,`${name} exists`);
  assert.notEqual(end,-1,`${next} boundary exists`);
  return source.slice(start,end);
}

test("outbox idempotency keys reject action, owner and payload conflicts",()=>{
  const enqueue=section("enqueueAction","executeCaseBusinessAction");
  const queue=section("queueAction","executeQueuedAction");
  assert.match(enqueue,/IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_ACTION_OR_PAYLOAD/);
  assert.match(enqueue,/existing\.case_id===caseId/);
  assert.match(enqueue,/stableJson\(JSON\.parse/);
  assert.match(queue,/IDEMPOTENCY_CONFLICT/);
  assert.match(queue,/stableJson\(JSON\.parse/);
  assert.match(source,/function stableJson\(value\)/);
});

test("generic action executor cannot mutate mission or accounting state",()=>{
  const executor=section("executeQueuedAction","operationalExecute");
  assert.doesNotMatch(executor,/dynamicUpdate\(env,'missions'/);
  assert.doesNotMatch(executor,/INSERT INTO accounting_ledger/);
  assert.match(executor,/DEDICATED_VERIFIED_ADAPTER_REQUIRED/);
  assert.match(executor,/WAITING_REVIEW/);
});

test("generic operational execution endpoint is disabled until dedicated adapters exist",()=>{
  const route=section("operationalExecute","scoreClients");
  assert.match(route,/OPERATIONAL_EXECUTION_ADAPTER_REQUIRED/);
  assert.match(route,/execution_enabled:false/);
  assert.doesNotMatch(route,/queueAction\(/);
});

test("unknown outbox actions are quarantined and never auto-completed",()=>{
  const processor=section("processActionOutbox","executeOperationalCase");
  assert.match(processor,/WAITING_REVIEW/);
  assert.match(processor,/Unknown action type is quarantined/);
  assert.match(processor,/WHERE id=\? AND status='PENDING'/);
  assert.doesNotMatch(processor,/SET status='COMPLETED'/);
  assert.doesNotMatch(processor,/JSON\.parse\(row\.payload_json/);
  assert.match(processor,/never needs to deserialize untrusted payloads/);
});

test("case retains manager approval until downstream verification succeeds",()=>{
  const execution=section("executeOperationalCase","approveOperationalCase");
  assert.match(execution,/requires_manager=\?/);
  assert.match(execution,/verified\?0:1/);
  assert.match(execution,/const status=verified\?'RESOLVED':'WAITING_ACTION'/);
});

test("background job route delegation is never reported as completed work",()=>{
  const jobs=section("processBackgroundJobs","isMutatingMethod");
  assert.match(jobs,/OUTBOX_PROCESSOR_DELEGATION_REQUIRED/);
  assert.match(jobs,/BRIEFING_ENDPOINT_DELEGATION_REQUIRED/);
  assert.match(jobs,/performed:false,reason:/);
  assert.match(jobs,/const done=result\.performed===true \|\| result\.overall===true/);
  assert.match(jobs,/done\?'DONE':'WAITING_PROVIDER'/);
  assert.doesNotMatch(jobs,/delegation:'Use \/api\/ops\/outbox\/process'\s*\}/);
  assert.doesNotMatch(jobs,/delegation:'Use \/api\/copilot\/briefing'\s*\}/);
});

test("background jobs use expiring leases and unique fencing tokens before execution",()=>{
  const jobs=section("processBackgroundJobs","isMutatingMethod");
  assert.match(jobs,/locked_at<=datetime\('now','-30 minutes'\)/);
  assert.match(jobs,/attempts<max_attempts/);
  assert.match(jobs,/const claimToken=crypto\.randomUUID\(\)/);
  assert.match(jobs,/result_json=\?/);
  assert.match(jobs,/status='PENDING'.*status='RUNNING'/s);
  assert.match(jobs,/Number\(claim\?\.meta\?\.changes\|\|0\)!==1/);
  assert.match(jobs,/ALREADY_CLAIMED_OR_CHANGED/);
  assert.ok(jobs.indexOf("ALREADY_CLAIMED_OR_CHANGED")<jobs.indexOf("const payload=JSON.parse"));
});

test("expired background jobs at their retry limit are terminally failed",()=>{
  const jobs=section("processBackgroundJobs","isMutatingMethod");
  assert.match(jobs,/JOB_LEASE_EXPIRED_MAX_ATTEMPTS/);
  assert.match(jobs,/status='RUNNING'.*locked_at<=datetime\('now','-30 minutes'\).*attempts>=max_attempts/s);
});

test("background job finalization and failure are fenced by the current lease token",()=>{
  const jobs=section("processBackgroundJobs","isMutatingMethod");
  assert.match(jobs,/WHERE id=\? AND status='RUNNING' AND result_json=\?/);
  assert.match(jobs,/LEASE_LOST_OR_ALREADY_FINALIZED/);
  assert.match(jobs,/const finalized=await env\.DB\.prepare/);
  assert.match(jobs,/const failed=await env\.DB\.prepare/);
});
test("background job terminal and retry transitions require the active RUNNING claim",()=>{
  const jobs=section("processBackgroundJobs","isMutatingMethod");
  assert.match(jobs,/WHERE id=\? AND status='RUNNING'/);
  assert.match(jobs,/const finalized=await env\.DB\.prepare/);
  assert.match(jobs,/const failed=await env\.DB\.prepare/);
  assert.match(jobs,/Number\(finalized\?\.meta\?\.changes\|\|0\)!==1/);
  assert.match(jobs,/Number\(failed\?\.meta\?\.changes\|\|0\)===1/);
  assert.match(jobs,/ALREADY_CLAIMED_OR_CHANGED/);
});
