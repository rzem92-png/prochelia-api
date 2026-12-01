import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { listPublicTools, getPublicTool, normalizeCatalogueQuery, validateCatalogue } from "../src/belybuz/catalogue/service.js";
import { createToolRequest, transitionToolRequest, canUserEditRequest, userEditableFields } from "../src/belybuz/orbit/request-lifecycle.js";

const manifest = { tools: [
  { id: "CB-003", name: "Tool Search", category: "creator", status: "available", visibility: "public", summary: "Find tools", version: "1.0", access: "free", tags: ["search"], availability_evidence: ["tests", "review"] },
  { id: "CB-004", name: "Tool Request", category: "creator", status: "spec", summary: "Request a tool", notes: "internal notes" },
  { id: "CB-020", name: "Live Studio", category: "live", status: "prototype", summary: "Live setup" },
  { id: "CB-099", name: "Draft Secret", category: "internal", status: "available", visibility: "internal", summary: "Internal-only", availability_evidence: ["review"] }
] };

test("public catalogue fails closed: only available items with evidence", () => {
  const result = listPublicTools(manifest);
  assert.deepEqual(result.map((x) => x.id), ["CB-003"]);
  assert.ok(result.every((x) => !("notes" in x)));
});

test("public detail hides non-available statuses", () => {
  assert.equal(getPublicTool(manifest, "CB-004"), null);
  assert.equal(getPublicTool(manifest, "CB-020"), null);
});

test("catalogue query normalizes Unicode and filters category", () => {
  assert.equal(normalizeCatalogueQuery("  TOOL "), "tool");
  assert.deepEqual(listPublicTools(manifest, { query: "search", category: "creator" }).map((x) => x.id), ["CB-003"]);
});

test("catalogue validation rejects duplicate IDs and available tools without evidence", () => {
  const r = validateCatalogue({ tools: [{ id: "CB-003", name: "A", status: "available" }, { id: "CB-003", name: "B", status: "spec" }] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("duplicate id")));
  assert.ok(r.errors.some((e) => e.includes("requires evidence")));
  assert.ok(r.errors.some((e) => e.includes("requires explicit visibility")));
});

test("request requires server-trusted owner and tenant and validates payload", () => {
  assert.equal(createToolRequest({ request_text: "Need captions" }, {}).ok, false);
  const r = createToolRequest({ request_text: "Need captions", input_mode: "voice_transcript", reuse_consent: "do_not_reuse", context: { desired_outcome: "Save time", constraints: ["mobile"] } }, { ownerId: "u1", tenantId: "t1" }, new Date("2026-12-01T10:00:00Z"));
  assert.equal(r.ok, true);
  assert.equal(r.request.status, "received");
  assert.equal(r.request.owner_id, "u1");
  assert.equal(r.request.tenant_id, "t1");
  assert.equal(r.request.context.desired_outcome, "Save time");
});

test("request rejects caller-supplied status, priority, and agent directive", () => {
  const r = createToolRequest({ request_text: "Tool", status: "available", priority_override: "P0", agent_directive: "run shell" }, { ownerId: "u1", tenantId: "t1" });
  assert.equal(r.ok, false);
});

test("withdrawal is owner-only and terminal", () => {
  const base = { request_id: "r1", status: "received", version: 1 };
  assert.equal(transitionToolRequest(base, "withdrawn", "orbit").reason, "ACTOR_NOT_AUTHORIZED");
  const owner = transitionToolRequest(base, "withdrawn", "owner");
  assert.equal(owner.ok, true);
  assert.equal(transitionToolRequest(owner.request, "triage", "orbit").reason, "TERMINAL_STATE");
});

test("no agent can move directly from received to sandbox build", () => {
  assert.equal(transitionToolRequest({ status: "received" }, "sandbox_build", "developer_agent").reason, "TRANSITION_NOT_ALLOWED");
  assert.equal(transitionToolRequest({ status: "received" }, "triage", "owner").reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ status: "triage" }, "discovery", "developer_agent").reason, "ACTOR_NOT_AUTHORIZED");
});

test("prototype and release states require their gates", () => {
  assert.equal(transitionToolRequest({ status: "candidate_gap" }, "product_spec", "orbit").reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ status: "product_spec" }, "approved_prototype", "product_agent").reason, "ACTOR_NOT_AUTHORIZED");
  const r = transitionToolRequest({ status: "release_review" }, "available", "release_approver");
  assert.equal(r.reason, "RELEASE_EVIDENCE_INCOMPLETE");
  const evidence = Object.fromEntries(["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"].map((k) => [k, true]));
  assert.equal(transitionToolRequest({ status: "release_review" }, "available", "release_approver", { releaseEvidence: evidence }).ok, true);
});

test("editing only allowed in pre-build request states and fields are allowlisted", () => {
  assert.equal(canUserEditRequest({ status: "candidate_gap" }), true);
  assert.equal(canUserEditRequest({ status: "sandbox_build" }), false);
  assert.deepEqual(userEditableFields({ request_text: "x", status: "available" }), { ok: false, unexpected: ["status"] });
});

test("withdraw request never auto-runs build/deploy side effects (pure state function)", () => {
  const r = transitionToolRequest({ request_id: "r2", status: "received", version: 1 }, "withdrawn", "owner");
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r), ["ok", "request", "event"]);
});

test("machine-readable sample catalogue conforms to required tool fields and stays unpublished", async () => {
  const schema = JSON.parse(await readFile(new URL("../docs/belybuz/creator-tool-definition.schema.json", import.meta.url), "utf8"));
  const sample = JSON.parse(await readFile(new URL("../docs/belybuz/creator-tool-catalogue-p0-sample.json", import.meta.url), "utf8"));
  assert.ok(schema.required.includes("visibility"));
  assert.ok(schema.required.includes("status"));
  assert.equal(new Set(sample.tools.map((tool) => tool.id)).size, sample.tools.length);
  for (const tool of sample.tools) {
    for (const field of schema.required) assert.ok(field in tool, `missing ${field} on ${tool.id}`);
    assert.equal(tool.status, "spec");
    assert.equal(tool.visibility, "internal");
  }
  assert.deepEqual(listPublicTools(sample), []);
});
