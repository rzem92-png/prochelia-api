import test from "node:test";
import assert from "node:assert/strict";
import { validateMissionContext, transitionMission, authorizeMissionAction, isTerminalMissionState } from "../src/belybuz/mission-lifecycle.js";

const actor = { userId: "u-1", tenantId: "t-1" };
const mission = { id: "m-1", tenant_id: "t-1", requester_id: "u-1", status: "QUEUED" };

test("mission context requires authenticated same-tenant requester", () => {
  assert.equal(validateMissionContext(null, mission).code, "AUTH_REQUIRED");
  assert.equal(validateMissionContext(actor, { ...mission, tenant_id: "t-2" }).code, "TENANT_MISMATCH");
  assert.equal(validateMissionContext({ ...actor, userId: "u-2" }, mission).code, "FORBIDDEN");
  assert.equal(validateMissionContext(actor, mission).ok, true);
});

test("mission state machine blocks invalid completion and requires verified result", () => {
  assert.equal(transitionMission(mission, "SUCCEEDED").code, "TRANSITION_NOT_ALLOWED");
  const running = transitionMission(mission, "RUNNING");
  assert.equal(running.ok, true);
  assert.equal(transitionMission(running.mission, "SUCCEEDED").code, "RESULT_NOT_VERIFIED");
  assert.equal(transitionMission(running.mission, "SUCCEEDED", { verified_result: true }).mission.status, "SUCCEEDED");
});

test("approval wait and retries require explicit conditions", () => {
  const running = transitionMission(mission, "RUNNING").mission;
  assert.equal(transitionMission(running, "WAITING_APPROVAL").code, "APPROVAL_REQUIREMENT_MISSING");
  assert.equal(transitionMission(running, "WAITING_APPROVAL", { approval_required: true }).mission.status, "WAITING_APPROVAL");
  const failed = transitionMission(running, "FAILED", { error_code: "PROVIDER_DOWN" }).mission;
  assert.equal(transitionMission(failed, "QUEUED").code, "RETRY_NOT_AUTHORIZED");
  assert.equal(transitionMission(failed, "QUEUED", { retry_authorized: true }).mission.status, "QUEUED");
});

test("sensitive actions cannot be authorized by agent grants", () => {
  const grant = { tenant_id: "t-1", user_id: "u-1", mission_id: "m-1", action: "publish_draft", expires_at: 5000 };
  assert.equal(authorizeMissionAction({ actor, mission, action: "move_money", grant, now: 1 }).code, "HUMAN_APPROVAL_REQUIRED");
  assert.equal(authorizeMissionAction({ actor, mission, action: "publish_draft", grant, now: 1 }).ok, true);
  assert.equal(authorizeMissionAction({ actor, mission, action: "publish_draft", grant: { ...grant, tenant_id: "t-2" }, now: 1 }).code, "VALID_GRANT_REQUIRED");
  assert.equal(authorizeMissionAction({ actor, mission, action: "publish_draft", grant, now: 6000 }).code, "VALID_GRANT_REQUIRED");
});

test("terminal states are not reopened", () => {
  assert.equal(isTerminalMissionState("SUCCEEDED"), true);
  assert.equal(transitionMission({ ...mission, status: "CANCELLED" }, "RUNNING").code, "TRANSITION_NOT_ALLOWED");
});
