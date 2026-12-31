import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAgentToolRequest, getAgentToolPolicy, listAgentToolPolicies } from "../src/supra-agent-governance.js";

test("tool registry is explicit, finite and has no implicit catch-all access", () => {
  const policies = listAgentToolPolicies();
  assert.ok(policies.length >= 10);
  assert.equal(getAgentToolPolicy("shell_exec"), null);
  assert.equal(getAgentToolPolicy("arbitrary_url_fetch"), null);
});

test("specialists receive only tools within their declared domain", () => {
  assert.deepEqual(evaluateAgentToolRequest({ agentId: "ELENA", toolId: "live_safety_read" }), {
    allowed: true, reason: "READ_ONLY_POLICY_ALLOWED", approvalRequired: false, risk: "LOW"
  });
  assert.equal(evaluateAgentToolRequest({ agentId: "ELENA", toolId: "cloudflare_read" }).reason, "AGENT_OUT_OF_SCOPE");
  assert.equal(evaluateAgentToolRequest({ agentId: "NO_SUCH_AGENT", toolId: "draft_internal" }).reason, "UNKNOWN_AGENT");
});

test("read-only tools are policy-eligible but this module never invokes them", () => {
  const result = evaluateAgentToolRequest({ agentId: "SECURITE", toolId: "github_read" });
  assert.equal(result.allowed, true);
  assert.equal(result.approvalRequired, false);
});

test("mutating tools remain blocked without a matching explicit approval", () => {
  const result = evaluateAgentToolRequest({ agentId: "NEXUS_SUPRA", toolId: "github_write" });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "EXPLICIT_APPROVAL_REQUIRED");
  assert.equal(result.approvalType, "FOUNDER");
});

test("even a matching approval cannot enable an adapter that is not implemented", () => {
  const result = evaluateAgentToolRequest({
    agentId: "NEXUS_SUPRA",
    toolId: "github_write",
    approval: { status: "approved", approvalType: "FOUNDER", approvalId: "approval-12345" }
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "MUTATING_ADAPTER_NOT_IMPLEMENTED");
});

test("contract, payment and production operations require distinct multi-party gates", () => {
  assert.equal(getAgentToolPolicy("contract_commitment").approval, "FOUNDER_AND_LEGAL");
  assert.equal(getAgentToolPolicy("payment_or_refund").approval, "FOUNDER_AND_FINANCE");
  assert.equal(getAgentToolPolicy("production_deploy").approval, "FOUNDER_AND_RELEASE_GATE");
});
