import test from "node:test";
import assert from "node:assert/strict";
import {
  listPublicTools, getPublicTool, normalizeCatalogueQuery, validateCatalogue
} from "../src/belybuz/catalogue/service.js";
import {
  createToolRequest, transitionToolRequest, canUserEditRequest, userEditableFields
} from "../src/belybuz/orbit/request-lifecycle.js";
import { discoverTools } from "../src/belybuz/orbit/discovery-service.js";

const manifest = { tools: [
  { id: "CB-003", name: "Tool Search", category: "creator", status: "available", visibility: "public", summary: "Find tools", version: "1.0", access: "free", tags: ["search"], availability_evidence: ["tests", "review"] },
  { id: "CB-004", name: "Tool Request", category: "creator", status: "spec", visibility: "internal", summary: "Request a tool", notes: "internal notes" },
  { id: "CB-020", name: "Live Studio", category: "live", status: "prototype", visibility: "internal", summary: "Live setup" },
  { id: "CB-099", name: "Draft Secret", category: "internal", status: "available", visibility: "internal", summary: "Internal-only", availability_evidence: ["review"] }
] };
const actor = (role, actorId = role, userId = undefined, tenantId = "t1") => ({ role, actorId, userId, tenantId });

test("public catalogue exposes only evidenced public available cards", () => {
  const result = listPublicTools(manifest);
  assert.deepEqual(result.map(item => item.id), ["CB-003"]);
  assert.equal("notes" in result[0], false);
  assert.deepEqual(getPublicTool(manifest, "CB-004"), null);
  assert.equal(normalizeCatalogueQuery("  TOOL "), "tool");
  assert.deepEqual(listPublicTools(manifest, { query: "search", category: "creator" }).map(item => item.id), ["CB-003"]);
});

test("catalogue rejects duplicate IDs, invalid visibility and missing or malformed evidence", () => {
  const duplicate = { tools: [
    { id: "CB-003", name: "A", category: "creator", status: "available", visibility: "public" },
    { id: "CB-003", name: "B", category: "creator", status: "spec", visibility: "internal" }
  ] };
  const result = validateCatalogue(duplicate);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes("duplicate id")));
  assert.ok(result.errors.some(error => error.includes("requires valid evidence")));
  const malformed = { tools: [{ id: "CB-101", name: "Public Tool", category: "creator", status: "available", visibility: "public", availability_evidence: ["", { secret: true }] }] };
  assert.equal(listPublicTools(malformed).length, 0);
  assert.equal(validateCatalogue(malformed).ok, false);
});

test("public card allowlist sanitizes nested metadata and tags", () => {
  const malformed = { tools: [{
    id: "CB-102", name: "Safe Tool", category: "creator", status: "available", visibility: "public",
    availability_evidence: ["review"], summary: { secret: "no" }, access: { internal: true }, tags: ["safe", { secret: "no" }]
  }] };
  assert.deepEqual(getPublicTool(malformed, "CB-102"), { id: "CB-102", name: "Safe Tool", category: "creator", tags: ["safe"] });
});

test("catalogue rejects accessor-backed and sparse arrays without invoking accessors", () => {
  let invoked = false;
  const hostile = { id: "CB-110", name: "Tool", category: "creator", status: "available", visibility: "public", availability_evidence: ["ok"] };
  Object.defineProperty(hostile, "name", { enumerable: true, get() { invoked = true; throw new Error("no"); } });
  assert.equal(validateCatalogue({ tools: [hostile] }).ok, false);
  assert.equal(invoked, false);
  const sparse = new Array(1);
  assert.equal(validateCatalogue({ tools: sparse }).ok, false);
});

test("request creation requires server-trusted owner and tenant and deep-freezes copied context", () => {
  assert.equal(createToolRequest({ request_text: "Need captions" }, {}).ok, false);
  const input = { request_text: "Need captions", input_mode: "voice_transcript", reuse_consent: "do_not_reuse", context: { desired_outcome: "Save time", constraints: ["mobile"] } };
  const result = createToolRequest(input, { ownerId: "u1", tenantId: "t1" }, new Date("2026-12-01T10:00:00Z"));
  assert.equal(result.ok, true);
  assert.equal(result.request.status, "received");
  assert.equal(result.request.owner_id, "u1");
  assert.equal(result.request.tenant_id, "t1");
  assert.ok(Object.isFrozen(result.request.context));
  assert.ok(Object.isFrozen(result.request.context.constraints));
  assert.throws(() => result.request.context.constraints.push("changed"), TypeError);
  assert.deepEqual(input.context.constraints, ["mobile"]);
});

test("request rejects privilege fields, unknown fields, invalid timestamps and unsafe context arrays", () => {
  assert.equal(createToolRequest({ request_text: "Tool", status: "available", priority_override: "P0", agent_directive: "run shell" }, { ownerId: "u1", tenantId: "t1" }).ok, false);
  assert.equal(createToolRequest("text", { ownerId: "u1", tenantId: "t1" }).ok, false);
  assert.equal(createToolRequest({ request_text: "Need a tool", context: { extra_profile_data: "secret" } }, { ownerId: "u1", tenantId: "t1" }).ok, false);
  assert.equal(createToolRequest({ request_text: "Need a tool", context: { constraints: new Array(1) } }, { ownerId: "u1", tenantId: "t1" }).ok, false);
  assert.equal(createToolRequest({ request_text: "Need a tool" }, { ownerId: "u1", tenantId: "t1" }, new Date("invalid")).ok, false);
});

test("withdrawal is owner-only, tenant-bound and terminal", () => {
  const request = { request_id: "r1", owner_id: "u1", tenant_id: "t1", status: "received", version: 1 };
  assert.equal(transitionToolRequest(request, "withdrawn", actor("orbit")).reason, "OWNER_ONLY_WITHDRAWAL");
  assert.equal(transitionToolRequest(request, "withdrawn", actor("user", "u2", "u2")).reason, "OWNER_ONLY_WITHDRAWAL");
  assert.equal(transitionToolRequest(request, "withdrawn", actor("user", "u1", "u1", "t2")).reason, "TENANT_MISMATCH");
  const owner = transitionToolRequest(request, "withdrawn", actor("user", "u1", "u1"));
  assert.equal(owner.ok, true);
  assert.equal(transitionToolRequest(owner.request, "triage", actor("orbit")).reason, "TERMINAL_STATE");
  assert.deepEqual(Object.keys(owner), ["ok", "request", "event"]);
});

test("request transitions require the correct actor, tenant, scope and state graph", () => {
  const received = { request_id: "r2", owner_id: "u1", tenant_id: "t1", status: "received", version: 1 };
  assert.equal(transitionToolRequest(received, "sandbox_build", actor("developer_agent")).reason, "TRANSITION_NOT_ALLOWED");
  assert.equal(transitionToolRequest(received, "triage", actor("user", "u1", "u1")).reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ ...received, status: "triage" }, "discovery", actor("developer_agent")).reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ ...received, status: "candidate_gap" }, "product_spec", actor("orbit")).reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ ...received, status: "product_spec" }, "approved_prototype", actor("product_agent")).reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ ...received, owner_id: undefined }, "withdrawn", actor("user", "u1", "u1")).reason, "REQUEST_SCOPE_REQUIRED");
  assert.equal(transitionToolRequest(received, "triage", { role: "orbit", actorId: "a1" }).reason, "TRUSTED_ACTOR_REQUIRED");
  assert.equal(transitionToolRequest(received, "triage", actor("orbit", "a1", undefined, "t2")).reason, "TENANT_MISMATCH");
});

test("release requires an independent release approver and a strict complete evidence allowlist", () => {
  const request = { request_id: "r3", owner_id: "u1", tenant_id: "t1", status: "release_review", version: 1 };
  assert.equal(transitionToolRequest(request, "available", actor("release_approver")).reason, "RELEASE_EVIDENCE_INCOMPLETE");
  const complete = Object.fromEntries(["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"].map(key => [key, true]));
  assert.equal(transitionToolRequest(request, "available", actor("release_approver"), { releaseEvidence: complete }).ok, true);
  assert.equal(transitionToolRequest(request, "available", actor("release_approver"), { releaseEvidence: { ...complete, unreviewed: true } }).reason, "RELEASE_EVIDENCE_INVALID");
  assert.equal(transitionToolRequest(request, "available", actor("release_approver"), { releaseEvidence: { ...complete, tests: "yes" } }).reason, "RELEASE_EVIDENCE_INVALID");
});

test("request editing and version exhaustion are bounded", () => {
  assert.equal(canUserEditRequest({ status: "candidate_gap" }), true);
  assert.equal(canUserEditRequest({ status: "sandbox_build" }), false);
  assert.deepEqual(userEditableFields({ request_text: "x", status: "available" }), { ok: false, unexpected: ["status"] });
  const exhausted = { request_id: "r4", owner_id: "u1", tenant_id: "t1", status: "received", version: Number.MAX_SAFE_INTEGER };
  assert.equal(transitionToolRequest(exhausted, "triage", actor("orbit")).reason, "INVALID_REQUEST_VERSION");
});

test("discovery exposes only approved public tools and keeps internal specs private", () => {
  const result = discoverTools(manifest, "search");
  assert.equal(result.outcome, "tool_found");
  assert.deepEqual(result.matches.map(item => item.id), ["CB-003"]);
  const internal = discoverTools(manifest, "live studio", { audience: "orbit" });
  assert.equal(internal.outcome, "candidate_gap_with_related_specs");
  assert.ok(internal.matches.some(item => item.id === "CB-020" && item.status === "prototype"));
  assert.equal(discoverTools(manifest, "live studio").outcome, "candidate_gap");
  assert.equal(discoverTools(manifest, "   ").outcome, "clarification_needed");
});

test("discovery fails closed on duplicate catalogue IDs and caps results", () => {
  const invalid = { tools: [manifest.tools[0], { ...manifest.tools[0], name: "Duplicate" }] };
  assert.deepEqual(discoverTools(invalid, "search", { audience: "orbit" }), { outcome: "catalogue_invalid", matches: [] });
  const many = { tools: Array.from({ length: 20 }, (_, index) => ({
    id: `CB-${String(index + 200).padStart(3, "0")}`, name: `Search Tool ${index}`, category: "creator",
    status: "available", visibility: "public", availability_evidence: ["review"]
  })) };
  assert.ok(discoverTools(many, "search", { limit: 50 }).matches.length <= 10);
});
