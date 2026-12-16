import test from "node:test";
import assert from "node:assert/strict";
import {
  HOSA_AGENT_ID,
  HOSA_SUPERVISOR_AGENT_ID,
  HOSA_READ_CAPABILITIES,
  HOSA_FORBIDDEN_CAPABILITIES,
  buildHomeServicesAgentBriefing
} from "../src/home-services-agent.js";

test("HOSA maps the home-services lifecycle to safe, ordered proposals", () => {
  const result = buildHomeServicesAgentBriefing({
    requests: [
      { id: "r1", status: "SUBMITTED", safety_review_status: "PENDING" },
      { id: "r10", status: "SUBMITTED", safety_review_status: "CLEARED" },
      { id: "r2", status: "QUALIFYING", safety_review_status: "CLEARED" },
      { id: "r3", status: "QUOTED", safety_review_status: "CLEARED" },
      { id: "r4", status: "ACCEPTED", safety_review_status: "CLEARED" },
      { id: "r5", status: "ACCEPTED", safety_review_status: "CLEARED" },
      { id: "r6", status: "SCHEDULED", safety_review_status: "CLEARED" },
      { id: "r7", status: "IN_PROGRESS", safety_review_status: "CLEARED" },
      { id: "r8", status: "COMPLETED", safety_review_status: "CLEARED" },
      { id: "r9", status: "DISPUTED", safety_review_status: "CLEARED" }
    ],
    assignments: [{ request_id: "r5", status: "ACCEPTED" }],
    visits: [],
    disputes: [{ request_id: "r9", status: "OPEN" }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.agent_id, HOSA_AGENT_ID);
  assert.equal(result.supervisor_agent_id, HOSA_SUPERVISOR_AGENT_ID);
  assert.equal(result.mode, "PROPOSE_ONLY");
  assert.equal(result.execution_allowed, false);
  assert.equal(result.approval_required, true);
  assert.deepEqual(result.read_capabilities, HOSA_READ_CAPABILITIES);
  assert.ok(result.forbidden_capabilities.includes("AUTHORIZE_PAYMENT"));
  assert.ok(result.forbidden_capabilities.includes("EXECUTE_PAYOUT"));
  assert.deepEqual(result.proposals.map(x => x.request_id), ["r9","r1","r10","r4","r2","r3","r5","r6","r7","r8"]);
  assert.deepEqual(result.proposals.map(x => x.action), [
    "REVIEW_DISPUTE","REVIEW_SAFETY","QUALIFY_REQUEST","MATCH_ELIGIBLE_PROVIDER","PREPARE_QUOTE",
    "AWAIT_CLIENT_ACCEPTANCE","SCHEDULE_VISIT","MONITOR_VISIT","COLLECT_COMPLETION_EVIDENCE","VERIFY_COMPLETION"
  ]);
  assert.ok(result.proposals.every(x => x.approval_required && !x.execution_allowed));
});

test("HOSA blocks execution and context access outside manager roles", () => {
  for (const actorRole of ["CLIENT","INTERVENANT","UNKNOWN"]) {
    const result = buildHomeServicesAgentBriefing({ actorRole, requests: [{ id: "r1", status: "SUBMITTED" }] });
    assert.equal(result.ok, false);
    assert.equal(result.error, "HOSA_MANAGER_SCOPE_REQUIRED");
    assert.equal(result.execution_allowed, false);
    assert.deepEqual(result.proposals, []);
  }
});

test("HOSA fails closed on malformed context and ignores unidentified requests", () => {
  const malformed = buildHomeServicesAgentBriefing({ requests: "not-an-array" });
  assert.equal(malformed.ok, false);
  assert.equal(malformed.error, "HOSA_CONTEXT_INVALID");
  const result = buildHomeServicesAgentBriefing({ requests: [null, {}, { id: "r1", status: "UNRECOGNIZED" }] });
  assert.equal(result.ok, true);
  assert.equal(result.total, 0);
});

test("HOSA does not recommend provider matching while a proposal is awaiting response", () => {
  const result = buildHomeServicesAgentBriefing({
    requests: [{ id: "r1", status: "ACCEPTED", safety_review_status: "CLEARED" }],
    assignments: [{ request_id: "r1", status: "PROPOSED" }]
  });
  assert.equal(result.proposals[0].action, "AWAIT_PROVIDER_RESPONSE");
  assert.equal(result.total, 1);
});

test("HOSA prioritizes active disputes over ordinary workflow actions", () => {
  const result = buildHomeServicesAgentBriefing({
    requests: [{ id: "r1", status: "IN_PROGRESS", safety_review_status: "CLEARED" }],
    disputes: [{ request_id: "r1", status: "INVESTIGATING" }]
  });
  assert.equal(result.proposals[0].action, "REVIEW_DISPUTE");
  assert.equal(result.proposals[0].priority, 100);
});

test("HOSA follows a scheduled visit instead of proposing a duplicate booking", () => {
  const result = buildHomeServicesAgentBriefing({
    requests: [{ id: "r1", status: "ACCEPTED", safety_review_status: "CLEARED" }],
    assignments: [{ request_id: "r1", status: "ACCEPTED" }],
    visits: [{ request_id: "r1", status: "SCHEDULED" }]
  });
  assert.equal(result.total, 1);
  assert.equal(result.proposals[0].action, "MONITOR_VISIT");
});
