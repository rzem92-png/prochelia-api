import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
function section(startName, endName) {
  const start = source.indexOf(`async function ${startName}(`);
  const end = source.indexOf(`\nasync function ${endName}(`, start + 1);
  assert.notEqual(start, -1, `${startName} exists`);
  assert.notEqual(end, -1, `${endName} boundary exists`);
  return source.slice(start, end);
}

test("mission assignment and rescheduling are queued for trusted validation, never directly written", () => {
  const actions = section("executeCaseBusinessAction", "processActionOutbox");
  assert.match(actions, /enqueueAction\(env,c\.id,'ASSIGN_REPLACEMENT'/);
  assert.match(actions, /enqueueAction\(env,c\.id,'RESCHEDULE_MISSION'/);
  assert.doesNotMatch(actions, /UPDATE\s+missions\s+SET/);
  const outbox = section("processActionOutbox", "executeQueuedAction");
  assert.match(outbox, /'MISSION_VERIFY_AND_NOTIFY'/);
  assert.match(outbox, /'ASSIGN_REPLACEMENT'/);
  assert.match(outbox, /'RESCHEDULE_MISSION'/);
});

test("manager approval does not mark a case resolved while outbox actions are unverified", () => {
  const execution = section("executeOperationalCase", "approveOperationalCase");
  assert.match(execution, /x\?\.verified===true/);
  assert.match(execution, /const status=verified\?'RESOLVED':'WAITING_ACTION'/);
  assert.match(execution, /verified\?'COMPLETED':'QUEUED'/);
  assert.match(execution, /CASE_ACTIONS_QUEUED/);
  assert.doesNotMatch(execution, /SET status='RESOLVED'/);
});

test("case approval is claimed once and final state, action and audit are committed together",()=>{
  const execution=section("executeOperationalCase","approveOperationalCase");
  assert.match(execution,/status='APPROVING'/);
  assert.match(execution,/WHERE id=\? AND status='OPEN'/);
  assert.match(execution,/Number\(claim\?\.meta\?\.changes\|\|0\)!==1/);
  assert.ok(execution.indexOf("CASE_APPROVAL_ALREADY_CLAIMED")<execution.indexOf("executeCaseBusinessAction"));
  assert.match(execution,/status==='WAITING_ACTION'.*already:true/s);
  assert.match(execution,/env\.DB\.batch\(\[/);
  assert.match(execution,/WHERE id=\? AND status='APPROVING'/);
  assert.match(execution,/CASE_APPROVAL_FINALIZATION_FAILED/);
  assert.match(execution,/CASE_APPROVAL_CLAIM_RELEASE_NOT_CONFIRMED/);
});

test("legacy cases without a copilot projection can still finalize an approved case",()=>{
  const execution=section("executeOperationalCase","approveOperationalCase");
  assert.match(execution,/const requiredWrites=\[0,1,3\]/);
  assert.match(execution,/writes\.some\(x=>x\?\.success!==true\)/);
  assert.match(execution,/requiredWrites\.some\(i=>Number\(writes\[i\]\?\.meta\?\.changes\|\|0\)!==1\)/);
  assert.doesNotMatch(execution,/writes\.some\(x=>x\?\.success!==true\|\|Number\(x\?\.meta\?\.changes\|\|0\)!==1\)/);
});
