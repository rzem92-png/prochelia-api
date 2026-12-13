import test from "node:test";
import assert from "node:assert/strict";
import { AGENTS, AGENT_CAPABILITIES, listAgents, getAgent, getAgentCapabilities, validateAgentTask, resolveAuthorizedTenantContext, evaluateExecutiveDecision, canAgentExecute, RESERVED_HUMAN_ACTIONS } from "../src/belybuz/agent-company.js";

function positiveEconomicCase(overrides = {}) {
  return {
    currency: "EUR",
    gross_collected_minor: 100000,
    psp_fees_minor: 3000,
    taxes_minor: 10000,
    refund_reserve_minor: 5000,
    chargeback_reserve_minor: 2000,
    creator_net_minor: 40000,
    rights_delivery_media_support_acquisition_costs_minor: 20000,
    contribution_margin_minor: 20000,
    creator_hours_minutes: 120,
    ...overrides
  };
}

test("roster contains the complete specialist company and one executive authority", () => {
  assert.equal(AGENTS.length, 22);
  assert.deepEqual(listAgents().map((a) => a.id), ["NEXUS_SUPRA","CFO","LEGAL","CYBER","NEGOTIATOR","CRISIS","OPERATIONS","ELENA","INNOVATION","TRUST","PARTNERSHIPS","PRODUCT","ENGINEERING","DATA","MEDIA","RIGHTS","LOCALIZATION","ACCESSIBILITY","GROWTH","SUPPORT","RISK_FRAUD","AUDITOR"]);
  assert.equal(getAgent("CFO").domain, "finance");
  assert.equal(getAgent("TRUST").domain, "trust_safety");
  assert.equal(getAgent("ENGINEERING").domain, "software_architecture");
  assert.equal(getAgent("RISK_FRAUD").domain, "risk_fraud");
  assert.equal(getAgent("UNKNOWN"), null);
});

test("task creation requires trusted user and tenant context", () => {
  assert.equal(validateAgentTask({agent_id:"CFO",title:"Budget",objective:"Review costs"}, {}).code, "AUTHENTICATED_TENANT_WORKSPACE_MEMBERSHIP_REQUIRED");
  const unverified = validateAgentTask({agent_id:"CFO",title:"Budget",objective:"Review costs"}, {userId:"u1",tenantId:"attacker-tenant",workspaceId:"w1",role:"OWNER"});
  assert.equal(unverified.ok, false);
  assert.equal(unverified.code, "AUTHENTICATED_TENANT_WORKSPACE_MEMBERSHIP_REQUIRED");
  const result = validateAgentTask({agent_id:"CFO",title:"Budget",objective:"Review costs",priority:"CRITICAL",status:"RUNNING"}, {userId:"u1",tenantId:"t1",workspaceId:"w1",role:"OWNER",membershipVerified:true});
  assert.equal(result.ok, true);
  assert.equal(result.task.status, "QUEUED");
  assert.equal(result.task.priority, "NORMAL");
  assert.equal(result.task.workspace_id, "w1");
  assert.equal(validateAgentTask({agent_id:"NEXUS_SUPRA",title:"Override",objective:"Do anything"}, {userId:"u1",tenantId:"t1",workspaceId:"w1",role:"OWNER",membershipVerified:true}).code, "AGENT_NOT_ASSIGNABLE");
});

test("NEXUS SUPRA issues final internal GO decision when all gates are satisfied", () => {
  const result = evaluateExecutiveDecision({action:"internal_operation",verified_funding:true,audit_evidence:true,rollback_plan:true});
  assert.equal(result.decision, "GO");
  assert.equal(result.final_authority, "NEXUS_SUPRA");
  assert.equal(result.executed, false);
});

test("unfunded founder advance and critical risks force NO_GO", () => {
  const result = evaluateExecutiveDecision({founder_personal_advance_eur:1,unresolved_critical_risk:true});
  assert.equal(result.decision, "NO_GO");
  assert.ok(result.blockers.includes("FOUNDER_PERSONAL_ADVANCE_FORBIDDEN"));
  assert.ok(result.blockers.includes("CRITICAL_RISK_UNRESOLVED"));
});

test("reserved actions require human approval and cannot be executed by an agent", () => {
  for (const action of RESERVED_HUMAN_ACTIONS) {
    assert.equal(evaluateExecutiveDecision({action}).decision, "NO_GO");
    assert.equal(canAgentExecute("CFO", action, [action]), false);
  }
  assert.equal(canAgentExecute("CFO", "prepare_forecast", ["prepare_forecast"]), true);
  assert.equal(canAgentExecute("NEXUS_SUPRA", "prepare_forecast", ["prepare_forecast"]), false);
});

test("missing legal, security and cost reviews produce CONDITIONAL_GO", () => {
  const result = evaluateExecutiveDecision({legal_review_required:true,security_review_required:true,cost_review_required:true});
  assert.equal(result.decision, "CONDITIONAL_GO");
  assert.deepEqual(result.conditions, ["LEGAL_REVIEW_REQUIRED","SECURITY_REVIEW_REQUIRED","COST_REVIEW_REQUIRED"]);
});

test("paid commitments require explicitly verified funding before GO", () => {
  for (const action of ["creator_payout","launch_paid_campaign","sponsor_commitment","publish_paid_offer","fund_prize_pool","publish_ticketed_event","paid_live_event","creator_performance_bonus","purchase_inventory"]) {
    const unknown = evaluateExecutiveDecision({action});
    assert.equal(unknown.decision, "NO_GO", action);
    assert.ok(unknown.blockers.includes("FUNDING_NOT_VERIFIED"), action);
    const funded = evaluateExecutiveDecision({action,verified_funding:true,audit_evidence:true,rollback_plan:true,economic_case:positiveEconomicCase()});
    assert.equal(funded.decision, "GO", action);
  }
});

test("invalid or negative founder advance values cannot bypass the funding constitution", () => {
  for (const value of [-1, "not-a-number", Infinity, NaN]) {
    const result = evaluateExecutiveDecision({founder_personal_advance_eur:value});
    assert.equal(result.decision, "NO_GO");
    assert.ok(result.blockers.includes("INVALID_FOUNDER_ADVANCE_AMOUNT"));
  }
});

test("every specialist has a non-empty domain capability contract", () => {
  assert.deepEqual(Object.keys(AGENT_CAPABILITIES).sort(), AGENTS.map((agent) => agent.id).sort());
  for (const agent of AGENTS) {
    const capabilities = getAgentCapabilities(agent.id);
    assert.ok(Array.isArray(capabilities) && capabilities.length > 0, agent.id);
    assert.equal(new Set(capabilities).size, capabilities.length, agent.id);
  }
  assert.equal(getAgentCapabilities("UNKNOWN"), null);
  assert.ok(getAgentCapabilities("ELENA").includes("coordinate_specialists"));
  assert.ok(getAgentCapabilities("NEXUS_SUPRA").includes("block_unfunded_commitment"));
  assert.ok(getAgentCapabilities("AUDITOR").includes("verify_release_evidence"));
});



test("paid commercial commitments require a reconciled positive contribution margin", async () => {
  const { validateCommercialEconomicCase } = await import("../src/belybuz/agent-company.js");
  const valid = validateCommercialEconomicCase(positiveEconomicCase());
  assert.equal(valid.ok, true);
  assert.equal(valid.contribution_margin_minor, 20000);
  assert.equal(valid.creator_net_minor, 40000);
  assert.equal(valid.currency, "EUR");

  const missing = evaluateExecutiveDecision({action:"publish_paid_offer",verified_funding:true});
  assert.equal(missing.decision, "NO_GO");
  assert.ok(missing.blockers.includes("ECONOMIC_CASE_REQUIRED"));

  const zeroMargin = positiveEconomicCase({contribution_margin_minor:0});
  assert.equal(validateCommercialEconomicCase(zeroMargin).code, "CONTRIBUTION_MARGIN_NOT_RECONCILED");
  const negativeMargin = positiveEconomicCase({
    gross_collected_minor:80000,
    contribution_margin_minor:0
  });
  assert.equal(validateCommercialEconomicCase(negativeMargin).code, "CONTRIBUTION_MARGIN_NOT_POSITIVE");

  const inconsistent = positiveEconomicCase({contribution_margin_minor:19999});
  assert.equal(validateCommercialEconomicCase(inconsistent).code, "CONTRIBUTION_MARGIN_NOT_RECONCILED");
  const fractional = positiveEconomicCase({psp_fees_minor:3.5});
  assert.equal(validateCommercialEconomicCase(fractional).code, "ECONOMIC_AMOUNT_INVALID");
  const invalidCurrency = positiveEconomicCase({currency:"eur"});
  assert.equal(validateCommercialEconomicCase(invalidCurrency).code, "ECONOMIC_CURRENCY_INVALID");
  const noTimeBasis = positiveEconomicCase({creator_hours_minutes:0});
  assert.equal(validateCommercialEconomicCase(noTimeBasis).code, "CREATOR_TIME_BASIS_REQUIRED");
});

test("economic gate blocks a paid commitment with non-positive reconciled margin", () => {
  const result = evaluateExecutiveDecision({
    action:"creator_payout",
    verified_funding:true,
    economic_case:positiveEconomicCase({
      gross_collected_minor:80000,
      contribution_margin_minor:0
    })
  });
  assert.equal(result.decision, "NO_GO");
  assert.ok(result.blockers.includes("CONTRIBUTION_MARGIN_NOT_POSITIVE"));
});

test("economic gate does not replace funding verification or human approval", () => {
  const result = evaluateExecutiveDecision({
    action:"publish_ticketed_event",
    verified_funding:false,
    economic_case:positiveEconomicCase()
  });
  assert.equal(result.decision, "NO_GO");
  assert.ok(result.blockers.includes("FUNDING_NOT_VERIFIED"));
  assert.ok(result.blockers.includes("HUMAN_APPROVAL_REQUIRED") === false);
});


test("tenant/workspace context comes only from active server-side membership", async () => {
  const lookup = async (userId) => {
    assert.equal(userId, "u1");
    return [{tenantId:"t1",workspaceId:"w1",role:"OWNER",status:"ACTIVE"}];
  };
  const resolved = await resolveAuthorizedTenantContext({sessionUserId:"u1",lookupMemberships:lookup});
  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.context, {
    userId:"u1",tenantId:"t1",workspaceId:"w1",role:"OWNER",membershipVerified:true
  });

  const selected = await resolveAuthorizedTenantContext({
    sessionUserId:"u1",requestedWorkspaceId:"w1",lookupMemberships:lookup
  });
  assert.equal(selected.ok, true);
  assert.equal(selected.context.tenantId, "t1");

  const denied = await resolveAuthorizedTenantContext({
    sessionUserId:"u1",requestedWorkspaceId:"other",lookupMemberships:lookup
  });
  assert.equal(denied.code, "WORKSPACE_MEMBERSHIP_NOT_AUTHORIZED");

  const none = await resolveAuthorizedTenantContext({
    sessionUserId:"u1",lookupMemberships:async () => []
  });
  assert.equal(none.code, "ACTIVE_MEMBERSHIP_REQUIRED");

  const multiple = await resolveAuthorizedTenantContext({
    sessionUserId:"u1",lookupMemberships:async () => [
      {tenantId:"t1",workspaceId:"w1",role:"OWNER",status:"ACTIVE"},
      {tenantId:"t2",workspaceId:"w2",role:"MEMBER",status:"ACTIVE"}
    ]
  });
  assert.equal(multiple.code, "WORKSPACE_SELECTION_REQUIRED");

  const revoked = await resolveAuthorizedTenantContext({
    sessionUserId:"u1",lookupMemberships:async () => [
      {tenantId:"t1",workspaceId:"w1",role:"OWNER",status:"REVOKED"}
    ]
  });
  assert.equal(revoked.code, "ACTIVE_MEMBERSHIP_REQUIRED");

  const outage = await resolveAuthorizedTenantContext({
    sessionUserId:"u1",lookupMemberships:async () => { throw new Error("database unavailable"); }
  });
  assert.equal(outage.code, "MEMBERSHIP_LOOKUP_FAILED");

  const noLookup = await resolveAuthorizedTenantContext({sessionUserId:"u1"});
  assert.equal(noLookup.code, "AUTHENTICATED_MEMBERSHIP_LOOKUP_REQUIRED");
});
