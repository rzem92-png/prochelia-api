import test from "node:test";
import assert from "node:assert/strict";
import { NexusSupraAgent } from "../src/belybuz/nexus-supra-agent.js";

const objective = "Assess financial continuity risk under a severe market disruption";
const specialistOutput = JSON.stringify({
  summary: "The supplied task is insufficient for a verified financial conclusion.",
  claims: [],
  assumptions: ["No financial statements or cash-flow data were supplied"],
  risks: ["Liquidity exposure cannot be quantified from the task alone"],
  recommendations: ["Obtain verified cash-flow and receivables data"],
  confidence: "LOW"
});
const auditorOutput = JSON.stringify({
  summary: "Independent review completed; the specialist did not claim unsupported facts.",
  claims: [],
  assumptions: ["Only the submitted specialist report was available"],
  risks: ["No source documents were independently verified"],
  recommendations: ["Keep all conclusions provisional until source evidence is reviewed"],
  confidence: "MEDIUM",
  review_status: "CHALLENGED",
  challenges: ["No independent financial evidence was attached"]
});

function makeAgent(modelOutput = specialistOutput) {
  const agent = Object.create(NexusSupraAgent.prototype);
  agent.state = {};
  agent.setState = (state) => { agent.state = state; };
  agent.calls = 0;
  agent.lastInput = null;
  agent.env = { AI: { run: async (_model, input) => {
    agent.calls += 1;
    agent.lastInput = input;
    assert.equal(input.max_tokens, 384);
    assert.ok(input.messages.some((message) => message.role === "system"));
    return { response: modelOutput };
  } } };
  return agent;
}

function request(body) {
  return new Request("https://belybuz.test/agents/nexus-supra/executive/team/collaborate/invoke", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

test("invokes one assigned specialist as a real bounded model call and returns a server-bound report", async () => {
  const agent = makeAgent();
  const response = await agent.invokeSpecialist(request({
    task_id: "finance-task-1", objective, domains: ["FINANCE"], risk: "MEDIUM", agent_id: "cfo"
  }));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.report.agent_id, "cfo");
  assert.equal(payload.mode, "GOVERNED_SPECIALIST_REPORT");
  assert.equal(payload.authority.financial_execution, false);
  assert.equal(agent.calls, 1);
  assert.equal(agent.state.reasoningCallsHour, 1);
});

test("requires tenant-stored specialist reports before invoking the independent auditor", async () => {
  const agent = makeAgent();
  const specialist = await agent.invokeSpecialist(request({
    task_id: "finance-task-2", objective, domains: ["FINANCE"], risk: "HIGH", agent_id: "cfo"
  }));
  assert.equal(specialist.status, 200);
  assert.ok(agent.state.specialistReports["finance-task-2"].reports.cfo);
  agent.env.AI.run = async () => ({ response: auditorOutput });
  const audit = await agent.invokeSpecialist(request({
    task_id: "finance-task-2", objective, domains: ["FINANCE"], risk: "HIGH", agent_id: "auditor"
  }));
  assert.equal(audit.status, 200);
  const payload = await audit.json();
  assert.equal(payload.report.agent_id, "auditor");
  assert.equal(payload.report.review_status, "CHALLENGED");
  assert.equal(payload.authority.legal_commitments, false);
  const reconciled = await agent.onRequest(new Request("https://belybuz.test/agents/nexus-supra/executive/team/collaborate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ task_id: "finance-task-2", objective, domains: ["FINANCE"], risk: "HIGH" })
  }));
  assert.equal(reconciled.status, 200);
  const result = await reconciled.json();
  assert.equal(result.result.status, "BLOCKED_PENDING_REVIEW");
  assert.equal(result.result.human_review_required, true);
  assert.equal(result.round.execution.model_invocations, 2);
});

test("rejects unassigned specialists, client-supplied reports and auditor calls without tenant-stored reports", async () => {
  const agent = makeAgent();
  const unassigned = await agent.invokeSpecialist(request({
    task_id: "finance-task-3", objective, domains: ["FINANCE"], agent_id: "legal"
  }));
  assert.equal(unassigned.status, 400);
  const spoofed = await agent.invokeSpecialist(request({
    task_id: "finance-task-4", objective, domains: ["FINANCE"], agent_id: "auditor",
    reports: [{ agent_id: "cfo" }]
  }));
  assert.equal(spoofed.status, 400);
  const missing = await agent.invokeSpecialist(request({
    task_id: "finance-task-5", objective, domains: ["FINANCE"], agent_id: "auditor"
  }));
  assert.equal(missing.status, 409);
  assert.equal(agent.calls, 0);
});

test("shares a strict three-call hourly and twelve-call daily budget with executive reasoning", async () => {
  const agent = makeAgent();
  for (let index = 0; index < 3; index += 1) {
    const response = await agent.invokeSpecialist(request({
      task_id: `budget-task-${index}`, objective, domains: ["FINANCE"], agent_id: "cfo"
    }));
    assert.equal(response.status, 200);
  }
  const blocked = await agent.invokeSpecialist(request({
    task_id: "budget-task-4", objective, domains: ["FINANCE"], agent_id: "cfo"
  }));
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, "REASONING_BUDGET_EXHAUSTED");
  assert.equal(agent.calls, 3);
  assert.equal(agent.state.reasoningCallsDay, 3);
});

test("fails closed when the model does not return the exact JSON report contract", async () => {
  const agent = makeAgent("I cannot provide structured output.");
  const response = await agent.invokeSpecialist(request({
    task_id: "invalid-output-task", objective, domains: ["FINANCE"], agent_id: "cfo"
  }));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, "SPECIALIST_MODEL_REQUEST_FAILED");
  assert.equal(agent.state.reasoningCallsHour, 1);
});


test("rejects oversized model reports before storing them in tenant state", async () => {
  const oversized = JSON.stringify({
    summary: "A sufficiently long specialist summary.",
    claims: Array.from({ length: 20 }, (_, index) => ({
      claim_id: `claim-${index}`,
      statement: "x".repeat(600),
      evidence_refs: [],
      confidence: "LOW"
    })),
    assumptions: [],
    risks: [],
    recommendations: [],
    confidence: "LOW"
  });
  const agent = makeAgent(oversized);
  const response = await agent.invokeSpecialist(request({
    task_id: "oversized-report-task", objective, domains: ["FINANCE"], agent_id: "cfo"
  }));
  assert.equal(response.status, 502);
  assert.equal(agent.state.specialistReports, undefined);
});


test("legal specialist receives explicit French, EU and Algerian jurisdiction safeguards", async () => {
  const agent = makeAgent();
  const response = await agent.invokeSpecialist(request({
    task_id: "legal-task-1",
    objective: "Assess legal compliance questions for cross-border operations",
    domains: ["LEGAL"],
    agent_id: "legal"
  }));
  assert.equal(response.status, 200);
  const system = agent.lastInput.messages.find((message) => message.role === "system").content;
  assert.match(system, /French, EU, Algerian/);
  assert.match(system, /official source, publication date and effective date/);
  assert.match(system, /never promise liability protection/);
});


test("HOSA receives explicit home-services safeguards and no autonomous booking or dispatch authority", async () => {
  const agent = makeAgent();
  const response = await agent.invokeSpecialist(request({
    task_id: "hosa-task-1",
    objective: "Review a home-services visit request and identify missing information",
    domains: ["HOME_SERVICES"],
    agent_id: "hosa"
  }));
  assert.equal(response.status, 200);
  const system = agent.lastInput.messages.find((message) => message.role === "system").content;
  assert.match(system, /Do not invent provider availability, quotes, credentials/);
  assert.match(system, /Do not book, dispatch, change prices/);
  assert.match(system, /escalate safety, safeguarding and service-quality concerns/);
});

test("trust, safety, risk and marketplace specialists receive bounded domain policies", async () => {
  const cases = [
    { domain: "TRUST", agent_id: "elena", expected: /appeal rights and human review/ },
    { domain: "SAFETY", agent_id: "protect", expected: /non-coercive safety triage/ },
    { domain: "RISK_FRAUD", agent_id: "risk_fraud", expected: /anomaly signals as leads, not proof/ },
    { domain: "MARKETPLACE", agent_id: "marketplace", expected: /fair matching and transparent offer quality/ }
  ];
  for (const [index, item] of cases.entries()) {
    const agent = makeAgent();
    const response = await agent.invokeSpecialist(request({
      task_id: `domain-policy-task-${index}`,
      objective: "Review the supplied case and prepare a bounded recommendation",
      domains: [item.domain],
      agent_id: item.agent_id
    }));
    assert.equal(response.status, 200);
    const system = agent.lastInput.messages.find((message) => message.role === "system").content;
    assert.match(system, item.expected);
  }
});
