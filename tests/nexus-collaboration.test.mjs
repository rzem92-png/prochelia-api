import test from "node:test";
import assert from "node:assert/strict";
import { buildNexusCollaborationRound, reconcileNexusCollaboration } from "../src/belybuz/nexus-collaboration.js";

const round = (risk="LOW") => buildNexusCollaborationRound({
  task_id:"task-2026-001", objective:"Evaluate continuity and legal exposure for a cross-border service disruption",
  domains:["OPERATIONS","LEGAL","CRISIS"], risk
}).round;

function reportsFor(r) {
  return r.assignments.map((assignment) => assignment.agent_id === "auditor"
    ? { agent_id:"auditor", summary:"Independent review completed with no unresolved challenge", claims:[], assumptions:[], risks:[], recommendations:["Retain evidence references"], confidence:"HIGH", review_status:"REVIEWED", challenges:[] }
    : { agent_id:assignment.agent_id, summary:"Specialist analysis completed within assigned domain", claims:[{claim_id:"claim-shared-1",statement:"Continuity depends on verified supplier availability",evidence_refs:["evidence-1"],confidence:"MEDIUM"}], assumptions:["Supplier records are current"], risks:["Availability may change"], recommendations:["Verify supplier status"], confidence:"MEDIUM" });
}

test("creates bounded collaboration tasks with an independent auditor and no tools", () => {
  const result=buildNexusCollaborationRound({task_id:"task-1",objective:"Analyze operational and legal exposure during a major disruption",domains:["OPERATIONS","LEGAL"],risk:"HIGH"});
  assert.equal(result.ok,true);
  assert.equal(result.round.assignments.at(-1).agent_id,"auditor");
  assert.equal(result.round.assignments.at(-1).role,"INDEPENDENT_REVIEWER");
  assert.equal(result.round.execution.model_invocations,0);
  assert.equal(result.round.execution.tools_enabled,false);
  assert.ok(result.round.collaboration_rules.includes("conflicting_claims_block_consensus"));
});

test("rejects malformed, oversized, sensitive or unknown task inputs", () => {
  assert.equal(buildNexusCollaborationRound({task_id:"bad id",objective:"A sufficiently long objective",domains:["LEGAL"]}).code,"INVALID_COLLABORATION_TASK");
  assert.equal(buildNexusCollaborationRound({task_id:"__proto__",objective:"A sufficiently long objective",domains:["LEGAL"]}).code,"INVALID_COLLABORATION_TASK");
  assert.equal(buildNexusCollaborationRound({task_id:"task-1",objective:"Contact person@example.test for legal analysis",domains:["LEGAL"]}).code,"SENSITIVE_COLLABORATION_INPUT");
  assert.equal(buildNexusCollaborationRound({task_id:"task-1",objective:"Analyze legal exposure in detail",domains:["UNKNOWN"]}).code,"INVALID_DELEGATION_DOMAINS");
});

test("requires every specialist report and independent auditor review before advisory readiness", () => {
  const r=round();
  assert.equal(reconcileNexusCollaboration(r,reportsFor(r).slice(0,-1)).code,"COLLABORATION_REPORTS_INCOMPLETE");
  const result=reconcileNexusCollaboration(r,reportsFor(r));
  assert.equal(result.ok,true);
  assert.equal(result.result.status,"ADVISORY_READY");
  assert.equal(result.result.human_review_required,false);
});

test("auditor challenges block consensus and require escalation", () => {
  const r=round();
  const reports=reportsFor(r);
  const auditor=reports.find((item)=>item.agent_id==="auditor");
  auditor.review_status="CHALLENGED";
  auditor.challenges=["Supplier evidence is stale and must be revalidated"];
  const result=reconcileNexusCollaboration(r,reports);
  assert.equal(result.code,"COLLABORATION_ESCALATION_REQUIRED");
  assert.equal(result.result.status,"BLOCKED_PENDING_REVIEW");
  assert.equal(result.result.human_review_required,true);
});

test("unreferenced specialist claims cannot be marked reviewed without an explicit auditor challenge", () => {
  const r=round();
  const reports=reportsFor(r);
  for (const report of reports.filter((item)=>item.agent_id !== "auditor")) {
    for (const claim of report.claims) claim.evidence_refs=[];
  }
  assert.equal(reconcileNexusCollaboration(r,reports).code,"COLLABORATION_EVIDENCE_UNVERIFIED");
  const auditor=reports.find((item)=>item.agent_id==="auditor");
  auditor.review_status="CHALLENGED";
  auditor.challenges=["Claims have no independently supplied evidence references"];
  const challenged=reconcileNexusCollaboration(r,reports);
  assert.equal(challenged.result.status,"BLOCKED_PENDING_REVIEW");
  assert.equal(challenged.result.human_review_required,true);
});

test("conflicting specialist claims prevent consensus", () => {
  const r=round();
  const reports=reportsFor(r);
  reports[0].claims[0].statement="Continuity does not depend on verified supplier availability";
  const result=reconcileNexusCollaboration(r,reports);
  assert.equal(result.code,"COLLABORATION_CLAIM_CONFLICT");
});

test("rejects spoofed agent identity, arbitrary tool requests, duplicate reports and unreferenced evidence", () => {
  const r=round();
  const reports=reportsFor(r);
  reports[0].tool_call={name:"stripe.transfer",args:{}};
  assert.equal(reconcileNexusCollaboration(r,reports).code,"INVALID_SPECIALIST_REPORT");
  const clean=reportsFor(r);
  clean[1].agent_id=clean[0].agent_id;
  assert.equal(reconcileNexusCollaboration(r,clean).code,"INVALID_SPECIALIST_REPORT");
  const invalid=reportsFor(r);
  invalid[0].claims[0].evidence_refs=["not a valid id with spaces"];
  assert.equal(reconcileNexusCollaboration(r,invalid).code,"INVALID_SPECIALIST_REPORT");
});

test("high-risk collaboration always requires human review", () => {
  const r=round("HIGH");
  const result=reconcileNexusCollaboration(r,reportsFor(r));
  assert.equal(result.result.status,"ADVISORY_READY");
  assert.equal(result.result.human_review_required,true);
});

test("TRUST/ELENA collaboration requires privacy-minimized age assurance and human review", () => {
  const result = buildNexusCollaborationRound({
    task_id:"elena-trust-1",
    objective:"Assess age assurance, moderation appeals and LIVE safety controls",
    domains:["TRUST","OPERATIONS"],
    risk:"HIGH"
  });
  assert.equal(result.ok,true);
  const elena = result.round.assignments.find((item)=>item.agent_id==="elena");
  assert.ok(elena);
  assert.equal(elena.domain,"TRUST");
  assert.match(elena.instruction,/evidence-backed findings/);
  assert.equal(result.round.execution.tools_enabled,false);
  assert.equal(result.round.execution.writes_enabled,false);
  assert.ok(result.round.collaboration_rules.includes("no_agent_can_authorize_or_execute_actions"));
});


test("rejects specialist attempts to impersonate the independent auditor", () => {
  const r=round();
  const reports=reportsFor(r);
  reports[0].review_status="REVIEWED";
  reports[0].challenges=[];
  assert.equal(reconcileNexusCollaboration(r,reports).code,"INVALID_SPECIALIST_REPORT");
});

test("rejects contradictory auditor status and challenge payloads", () => {
  const r=round();
  const reports=reportsFor(r);
  const auditor=reports.find((item)=>item.agent_id==="auditor");
  auditor.review_status="REVIEWED";
  auditor.challenges=["An unresolved contradiction remains"];
  assert.equal(reconcileNexusCollaboration(r,reports).code,"INDEPENDENT_AUDIT_REQUIRED");

  auditor.review_status="CHALLENGED";
  auditor.challenges=[];
  assert.equal(reconcileNexusCollaboration(r,reports).code,"INDEPENDENT_AUDIT_REQUIRED");
});
