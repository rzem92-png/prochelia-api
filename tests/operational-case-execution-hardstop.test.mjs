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
