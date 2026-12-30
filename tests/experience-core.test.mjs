import test from "node:test";
import assert from "node:assert/strict";
import { createMission, transitionMission, attachMissionEvidence, reviewMissionEvidence } from "../src/experience-core.js";

const owner = { tenantId: "tenant-a", userId: "owner-a", role: "OWNER" };
const otherTenant = { tenantId: "tenant-b", userId: "owner-a", role: "OWNER" };
const base = () => createMission({
  id: "mission-1", tenantId: "tenant-a", ownerId: "owner-a",
  title: "Créer un atelier", objective: "Préparer un atelier collectif",
  successCriteria: ["Atelier réalisé"],
}, "2026-12-30T12:00:00.000Z");

test("mission validates required fields and success criteria", () => {
  assert.throws(() => createMission({}), /INVALID_/);
  assert.throws(() => createMission({ id:"m", tenantId:"t", ownerId:"o", title:"x", objective:"y", successCriteria:[] }), /INVALID_SUCCESS_CRITERIA/);
});

test("mission lifecycle is explicit and cannot complete without evidence", () => {
  let mission = transitionMission(base(), "open", owner);
  mission = transitionMission(mission, "in_progress", owner);
  assert.throws(() => transitionMission(mission, "completed", owner), /COMPLETION_REQUIRES_ACCEPTED_EVIDENCE/);
  mission = attachMissionEvidence(mission, { id:"proof-1", kind:"deliverable", reference:"sha256:abc", visibility:"private" }, owner);
  mission = transitionMission(mission, "submitted", owner);
  mission = reviewMissionEvidence(mission, "proof-1", "accepted", owner);
  assert.equal(mission.evidence[0].reviewStatus, "accepted");
  assert.throws(() => transitionMission(mission, "completed", owner), /INVALID_TRANSITION/);
  mission = transitionMission(mission, "in_progress", owner);
  mission = transitionMission(mission, "submitted", owner);
  mission = transitionMission(mission, "completed", owner);
  assert.equal(mission.status, "completed");
});

test("tenant isolation fails closed for transitions and evidence", () => {
  const mission = transitionMission(base(), "open", owner);
  assert.throws(() => transitionMission(mission, "in_progress", otherTenant), /TENANT_SCOPE_MISMATCH/);
  assert.throws(() => attachMissionEvidence(mission, { id:"p", kind:"file", reference:"ref" }, otherTenant), /TENANT_SCOPE_MISMATCH/);
});

test("non-owner cannot change lifecycle or review evidence", () => {
  const mission = transitionMission(base(), "open", owner);
  const member = { tenantId:"tenant-a", userId:"member-a", role:"MEMBER" };
  assert.throws(() => transitionMission(mission, "in_progress", member), /MISSION_FORBIDDEN/);
});

test("evidence defaults private and requires provenance fields", () => {
  let mission = transitionMission(base(), "open", owner);
  mission = transitionMission(mission, "in_progress", owner);
  mission = attachMissionEvidence(mission, { id:"proof-2", kind:"deliverable", reference:"opaque-ref" }, owner);
  assert.equal(mission.evidence[0].visibility, "private");
  assert.equal(mission.evidence[0].reviewStatus, "pending");
  assert.throws(() => attachMissionEvidence(mission, { id:"bad", kind:"x", reference:"y", visibility:"everyone" }, owner), /INVALID_EVIDENCE_VISIBILITY/);
});
