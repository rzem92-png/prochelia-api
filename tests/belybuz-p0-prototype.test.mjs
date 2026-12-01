import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { listPublicTools, getPublicTool, normalizeCatalogueQuery, validateCatalogue } from "../src/belybuz/catalogue/service.js";
import { createToolRequest, transitionToolRequest, canUserEditRequest, userEditableFields } from "../src/belybuz/orbit/request-lifecycle.js";
import { discoverTools } from "../src/belybuz/orbit/discovery-service.js";

const actor = (role, actorId = role, userId = undefined, tenantId = "t1") => ({ role, actorId, userId, tenantId });
const manifest = { tools: [
  { id: "CB-003", name: "Tool Search", category: "creator", status: "available", visibility: "public", summary: "Find tools", version: "1.0", access: "free", tags: ["search"], availability_evidence: ["tests", "review"] },
  { id: "CB-004", name: "Tool Request", category: "creator", status: "spec", visibility: "internal", summary: "Request a tool", notes: "internal notes" },
  { id: "CB-020", name: "Live Studio", category: "live", status: "prototype", visibility: "internal", summary: "Live setup" },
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
  assert.ok(r.errors.some((e) => e.includes("requires valid evidence")));
  assert.ok(r.errors.some((e) => e.includes("visibility invalid")));
  assert.deepEqual(listPublicTools({ tools: [{ id: "CB-003", name: "A", status: "available" }, { id: "CB-003", name: "B", status: "spec" }] }), []);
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
  const base = { request_id: "r1", owner_id: "u1", tenant_id: "t1", status: "received", version: 1 };
  assert.equal(transitionToolRequest(base, "withdrawn", actor("orbit")).reason, "ACTOR_NOT_AUTHORIZED");
  const owner = transitionToolRequest({ ...base, owner_id: "u1", tenant_id: "t1" }, "withdrawn", actor("user", "u1", "u1"));
  assert.equal(owner.ok, true);
  assert.equal(transitionToolRequest(owner.request, "triage", actor("orbit")).reason, "TERMINAL_STATE");
});

test("no agent can move directly from received to sandbox build", () => {
  assert.equal(transitionToolRequest({ request_id: "r0", owner_id: "u1", tenant_id: "t1", status: "received", version: 1 }, "sandbox_build", actor("developer_agent")).reason, "TRANSITION_NOT_ALLOWED");
  assert.equal(transitionToolRequest({ request_id: "r1", owner_id: "u1", tenant_id: "t1", status: "received", version: 1 }, "triage", actor("user")).reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ request_id: "r2", owner_id: "u1", tenant_id: "t1", status: "triage", version: 1 }, "discovery", actor("developer_agent")).reason, "ACTOR_NOT_AUTHORIZED");
});

test("prototype and release states require their gates", () => {
  assert.equal(transitionToolRequest({ request_id: "r4", owner_id: "u1", tenant_id: "t1", status: "candidate_gap", version: 1 }, "product_spec", actor("orbit")).reason, "ACTOR_NOT_AUTHORIZED");
  assert.equal(transitionToolRequest({ request_id: "r5", owner_id: "u1", tenant_id: "t1", status: "product_spec", version: 1 }, "approved_prototype", actor("product_agent")).reason, "ACTOR_NOT_AUTHORIZED");
  const r = transitionToolRequest({ request_id: "r6", owner_id: "u1", tenant_id: "t1", status: "release_review", version: 1 }, "available", actor("release_approver"));
  assert.equal(r.reason, "RELEASE_EVIDENCE_INCOMPLETE");
  const evidence = Object.fromEntries(["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"].map((k) => [k, true]));
  assert.equal(transitionToolRequest({ request_id: "r7", owner_id: "u1", tenant_id: "t1", status: "release_review", version: 1 }, "available", actor("release_approver"), { releaseEvidence: evidence }).ok, true);
});

test("editing only allowed in pre-build request states and fields are allowlisted", () => {
  assert.equal(canUserEditRequest({ status: "candidate_gap" }), true);
  assert.equal(canUserEditRequest({ status: "sandbox_build" }), false);
  assert.deepEqual(userEditableFields({ request_text: "x", status: "available" }), { ok: false, unexpected: ["status"] });
});

test("withdraw request never auto-runs build/deploy side effects (pure state function)", () => {
  const r = transitionToolRequest({ request_id: "r2", status: "received", version: 1, owner_id: "u1", tenant_id: "t1" }, "withdrawn", actor("user", "u1", "u1"));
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

test("owner identity and tenant are checked on withdrawal", () => {
  const request = { request_id: "r3", status: "received", version: 1, owner_id: "u1", tenant_id: "t1" };
  assert.equal(transitionToolRequest(request, "withdrawn", actor("user", "u2", "u2")).reason, "OWNER_ONLY_WITHDRAWAL");
  assert.equal(transitionToolRequest(request, "withdrawn", actor("user", "u1", "u1", "t2")).reason, "TENANT_MISMATCH");
  assert.equal(transitionToolRequest(request, "triage", "orbit").reason, "TRUSTED_ACTOR_REQUIRED");
});

test("request rejects unknown fields instead of silently accepting them", () => {
  const r = createToolRequest({ request_text: "Need a tool", hidden_action: "deploy", context: { extra_profile_data: "secret" } }, { ownerId: "u1", tenantId: "t1" });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("unexpected fields")));
  assert.ok(r.errors.some((e) => e.includes("unexpected context fields")));
});

test("ORBIT creator discovery only returns approved public available tools", () => {
  const r = discoverTools(manifest, "search");
  assert.equal(r.outcome, "tool_found");
  assert.deepEqual(r.matches.map((m) => m.id), ["CB-003"]);
  assert.ok(r.matches.every((m) => m.status === "available" && m.visibility === "public"));
});

test("ORBIT internal discovery can identify related planned tools without exposing them to creators", () => {
  const r = discoverTools(manifest, "live studio", { audience: "orbit" });
  assert.equal(r.outcome, "candidate_gap_with_related_specs");
  assert.ok(r.matches.some((m) => m.id === "CB-020" && m.status === "prototype"));
  assert.equal(discoverTools(manifest, "live studio").outcome, "candidate_gap");
});

test("discovery is bounded, deterministic and does not execute workflow actions", () => {
  const a = discoverTools(manifest, "tool search", { audience: "orbit", limit: 50 });
  const b = discoverTools(manifest, "tool search", { audience: "orbit", limit: 10 });
  assert.deepEqual(a.matches, b.matches);
  assert.ok(a.matches.length <= 10);
  assert.ok(a.matches.every((m) => !("notes" in m)));
});

test("empty discovery query asks for clarification instead of scanning", () => {
  assert.equal(discoverTools(manifest, "   ").outcome, "clarification_needed");
});


test("lifecycle fails closed when request owner or tenant scope is absent", () => {
  const scoped = { request_id: "r10", status: "received", version: 1, owner_id: "u1", tenant_id: "t1" };
  assert.equal(transitionToolRequest({ ...scoped, owner_id: undefined }, "withdrawn", actor("user", "u1", "u1")).reason, "REQUEST_SCOPE_REQUIRED");
  assert.equal(transitionToolRequest({ ...scoped, tenant_id: undefined }, "triage", actor("orbit")).reason, "REQUEST_SCOPE_REQUIRED");
});

test("lifecycle requires a trusted actor tenant and rejects cross-tenant transitions", () => {
  const scoped = { request_id: "r11", status: "received", version: 1, owner_id: "u1", tenant_id: "t1" };
  assert.equal(transitionToolRequest(scoped, "triage", { role: "orbit", actorId: "a1" }).reason, "TRUSTED_ACTOR_REQUIRED");
  assert.equal(transitionToolRequest(scoped, "triage", actor("orbit", "a1", undefined, "t2")).reason, "TENANT_MISMATCH");
});

test("owner withdrawal requires a non-empty authenticated user ID", () => {
  const scoped = { request_id: "r12", status: "received", version: 1, owner_id: "u1", tenant_id: "t1" };
  assert.equal(transitionToolRequest(scoped, "withdrawn", actor("user", "u1")).reason, "OWNER_ONLY_WITHDRAWAL");
});

test("release evidence is allowlisted and strictly boolean", () => {
  const scoped = { request_id: "r13", status: "release_review", version: 1, owner_id: "u1", tenant_id: "t1" };
  const complete = Object.fromEntries(["implemented", "tests", "security", "privacy", "accessibility", "cost_review", "documentation", "rollback"].map((k) => [k, true]));
  assert.equal(transitionToolRequest(scoped, "available", actor("release_approver"), { releaseEvidence: { ...complete, unreviewed: true } }).reason, "RELEASE_EVIDENCE_INVALID");
  assert.equal(transitionToolRequest(scoped, "available", actor("release_approver"), { releaseEvidence: { ...complete, tests: "yes" } }).reason, "RELEASE_EVIDENCE_INVALID");
});

test("catalogue availability evidence must contain non-empty bounded strings", () => {
  const malformed = { tools: [{ id: "CB-101", name: "Public Tool", category: "creator", status: "available", visibility: "public", availability_evidence: ["", { secret: true }] }] };
  assert.equal(listPublicTools(malformed).length, 0);
  assert.equal(validateCatalogue(malformed).ok, false);
});

test("public-card allowlist sanitizes malformed nested fields and tags", () => {
  const malformed = { tools: [{ id: "CB-102", name: "Safe Tool", category: "creator", status: "available", visibility: "public", availability_evidence: ["review"], summary: { secret: "no" }, access: { internal: true }, tags: ["safe", { secret: "no" }] }] };
  const card = getPublicTool(malformed, "CB-102");
  assert.deepEqual(card, { id: "CB-102", name: "Safe Tool", category: "creator", tags: ["safe"] });
});

test("created request context is copied and deeply frozen", () => {
  const input = { request_text: "Need a tool", context: { constraints: ["mobile"] } };
  const created = createToolRequest(input, { ownerId: "u1", tenantId: "t1" });
  assert.equal(created.ok, true);
  assert.ok(Object.isFrozen(created.request.context));
  assert.ok(Object.isFrozen(created.request.context.constraints));
  assert.throws(() => created.request.context.constraints.push("changed"), TypeError);
});

test("request creation rejects non-object payloads and invalid timestamps", () => {
  assert.equal(createToolRequest("text", { ownerId: "u1", tenantId: "t1" }).ok, false);
  assert.equal(createToolRequest({ request_text: "Need a tool" }, { ownerId: "u1", tenantId: "t1" }, new Date("invalid")).ok, false);
});

test("discovery safely ignores malformed non-string metadata containers", () => {
  const malformed = { tools: [{ id: "CB-103", name: "Draft Tool", category: "creator", status: "spec", visibility: "internal", tags: { hidden: true }, persona: "bad", workflow: {}, inputs: null, outputs: [] }] };
  const result = discoverTools(malformed, "draft tool", { audience: "orbit" });
  assert.equal(result.outcome, "candidate_gap_with_related_specs");
  assert.equal(result.matches[0].id, "CB-103");
});


test("lifecycle rejects version exhaustion instead of overflowing", () => {
  const scoped = { request_id: "r14", status: "received", version: Number.MAX_SAFE_INTEGER, owner_id: "u1", tenant_id: "t1" };
  assert.equal(transitionToolRequest(scoped, "triage", actor("orbit")).reason, "INVALID_REQUEST_VERSION");
});


test("ORBIT discovery fails closed on invalid catalogue and duplicate identifiers", () => {
  const invalid = { tools: [manifest.tools[0], { ...manifest.tools[0], name: "Duplicate" }] };
  const result = discoverTools(invalid, "search", { audience: "orbit" });
  assert.equal(result.outcome, "catalogue_invalid");
  assert.deepEqual(result.matches, []);
});

test("ORBIT discovery never recommends retired tools", () => {
  const retired = { tools: [{ id: "CB-104", name: "Retired Search", category: "creator", status: "retired", visibility: "internal" }] };
  const result = discoverTools(retired, "retired search", { audience: "orbit" });
  assert.equal(result.outcome, "candidate_gap");
  assert.deepEqual(result.matches, []);
});


import { validateIdempotencyInput, resolveIdempotency } from "../src/belybuz/orbit/idempotency.js";

test("idempotency validation requires trusted scope, bounded key and SHA-256 fingerprint", () => {
  assert.equal(validateIdempotencyInput({ ownerId: "u1", tenantId: "t1" }, "key-123456", "a".repeat(64)).ok, true);
  assert.equal(validateIdempotencyInput({}, "key-123456", "a".repeat(64)).ok, false);
  assert.equal(validateIdempotencyInput({ ownerId: "u1", tenantId: "t1" }, "short", "a".repeat(64)).ok, false);
  assert.equal(validateIdempotencyInput({ ownerId: "u1", tenantId: "t1" }, "key-123456", "not-hash").ok, false);
});

test("idempotency decision distinguishes create, replay and payload conflict", () => {
  const scope = { ownerId: "u1", tenantId: "t1" };
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  assert.equal(resolveIdempotency(null, scope, key, fingerprint).outcome, "create");
  const record = { owner_id: "u1", tenant_id: "t1", idempotency_key: key, payload_fingerprint: fingerprint, request_id: "req-1" };
  assert.deepEqual(resolveIdempotency(record, scope, key, fingerprint), { outcome: "replay", request_id: "req-1" });
  assert.equal(resolveIdempotency(record, scope, key, "c".repeat(64)).outcome, "conflict");
});

test("idempotency scope mismatch fails without revealing stored request ID", () => {
  const existing = { owner_id: "u2", tenant_id: "t1", idempotency_key: "request-123456", payload_fingerprint: "d".repeat(64), request_id: "private-id" };
  const result = resolveIdempotency(existing, { ownerId: "u1", tenantId: "t1" }, "request-123456", "d".repeat(64));
  assert.deepEqual(result, { outcome: "scope_conflict" });
  assert.ok(!JSON.stringify(result).includes("private-id"));
});


test("idempotency rejects non-plain scope and malformed stored record", () => {
  const scope = { ownerId: "u1", tenantId: "t1" };
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  assert.equal(resolveIdempotency(null, Object.create(scope), key, fingerprint).outcome, "invalid");
  assert.equal(resolveIdempotency({ ...scope, idempotency_key: key }, scope, key, fingerprint).outcome, "invalid_existing_record");
});


test("idempotency rejects malformed or oversized persisted identifiers", () => {
  const scope = { ownerId: "u1", tenantId: "t1" };
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  const base = { owner_id: "u1", tenant_id: "t1", idempotency_key: key, payload_fingerprint: fingerprint, request_id: "req-1" };
  assert.equal(resolveIdempotency({ ...base, request_id: "x".repeat(129) }, scope, key, fingerprint).outcome, "invalid_existing_record");
  assert.equal(resolveIdempotency({ ...base, idempotency_key: "bad key" }, scope, key, fingerprint).outcome, "invalid_existing_record");
  assert.equal(resolveIdempotency({ ...base, tenant_id: " t1 " }, scope, key, fingerprint).outcome, "invalid_existing_record");
});

test("idempotency fails closed on throwing getters in scope and persisted records", () => {
  const key = "request-123456";
  const fingerprint = "b".repeat(64);
  const hostileScope = Object.defineProperty({}, "ownerId", { get() { throw new Error("blocked"); } });
  assert.equal(resolveIdempotency(null, hostileScope, key, fingerprint).outcome, "invalid");
  const hostileRecord = Object.defineProperty({
    owner_id: "u1", tenant_id: "t1", idempotency_key: key,
    payload_fingerprint: fingerprint, request_id: "req-1"
  }, "request_id", { get() { throw new Error("blocked"); } });
  assert.equal(resolveIdempotency(hostileRecord, { ownerId: "u1", tenantId: "t1" }, key, fingerprint).outcome, "invalid_existing_record");
});


import { evaluateQuota } from "../src/belybuz/orbit/quota-guard.js";

const quotaFixture = (overrides = {}) => ({
  estimate: { costMinor: 100, units: 2, durationSeconds: 30, currency: "EUR", ...(overrides.estimate || {}) },
  limits: { maxCostMinor: 500, maxUnits: 10, maxDurationSeconds: 120, currency: "EUR", ...(overrides.limits || {}) },
  usage: { costMinor: 400, units: 8, durationSeconds: 90, ...(overrides.usage || {}) },
});

test("ORBIT quota preflight allows exact caps without rounding", () => {
  const result = evaluateQuota(quotaFixture());
  assert.equal(result.outcome, "allowed");
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.totals, { costMinor: 500, units: 10, durationSeconds: 120 });
  assert.deepEqual(result.remaining, { costMinor: 0, units: 0, durationSeconds: 0 });
});

test("ORBIT quota preflight blocks all exceeded dimensions with explicit reasons", () => {
  const result = evaluateQuota(quotaFixture({ estimate: { costMinor: 101, units: 3, durationSeconds: 31 } }));
  assert.equal(result.outcome, "blocked");
  assert.deepEqual(result.reasons, ["COST_CAP_EXCEEDED", "UNIT_CAP_EXCEEDED", "DURATION_CAP_EXCEEDED"]);
  assert.deepEqual(result.remaining, { costMinor: -1, units: -1, durationSeconds: -1 });
});

test("ORBIT quota preflight rejects currency mismatch and invalid numeric inputs", () => {
  assert.deepEqual(evaluateQuota(quotaFixture({ estimate: { currency: "USD" } })), { outcome: "invalid", errors: ["CURRENCY_MISMATCH"] });
  assert.equal(evaluateQuota(quotaFixture({ estimate: { costMinor: -1 } })).outcome, "invalid");
  assert.equal(evaluateQuota(quotaFixture({ usage: { units: 1.5 } })).outcome, "invalid");
  assert.equal(evaluateQuota(quotaFixture({ limits: { maxUnits: Number.MAX_SAFE_INTEGER + 1 } })).outcome, "invalid");
});

test("ORBIT quota preflight rejects unknown keys and inherited shapes", () => {
  const extra = quotaFixture();
  extra.estimate.extra = "ignored?";
  assert.equal(evaluateQuota(extra).outcome, "invalid");
  const inherited = Object.create({ estimate: extra.estimate, limits: extra.limits, usage: extra.usage });
  assert.equal(evaluateQuota(inherited).outcome, "invalid");
});

test("ORBIT quota preflight rejects arithmetic overflow", () => {
  const result = evaluateQuota(quotaFixture({
    estimate: { costMinor: Number.MAX_SAFE_INTEGER },
    usage: { costMinor: 1 },
    limits: { maxCostMinor: Number.MAX_SAFE_INTEGER },
  }));
  assert.deepEqual(result, { outcome: "invalid", errors: ["TOTAL_OVERFLOW"] });
});

test("ORBIT quota preflight fails closed on accessor properties", () => {
  const estimate = { units: 1, durationSeconds: 1, currency: "EUR" };
  Object.defineProperty(estimate, "costMinor", { enumerable: true, get() { throw new Error("blocked"); } });
  assert.deepEqual(evaluateQuota({ estimate, limits: quotaFixture().limits, usage: quotaFixture().usage }), { outcome: "invalid", errors: ["INVALID_ESTIMATE_SHAPE"] });
});

import { evaluateReservation } from "../src/belybuz/orbit/reservation-guard.js";

const reservationFixture = (overrides = {}) => ({
  scope: { tenantId: "tenant-1", ownerId: "owner-1" },
  candidate: { reservationId: "res-1", idempotencyKey: "key-1", fingerprint: "a".repeat(64), estimate: { costMinor: 10, units: 2, durationSeconds: 30, currency: "EUR" }, expiresAtMs: 2000 },
  policy: { limits: { maxCostMinor: 100, maxUnits: 10, maxDurationSeconds: 100, currency: "EUR" } },
  usage: { costMinor: 20, units: 1, durationSeconds: 10 },
  ledger: { version: 4, reservations: [] },
  expectedVersion: 4,
  nowMs: 1000,
  ...overrides,
});

const existingReservation = (overrides = {}) => ({
  reservationId: "res-existing", idempotencyKey: "key-existing", fingerprint: "b".repeat(64),
  tenantId: "tenant-1", ownerId: "owner-1",
  estimate: { costMinor: 15, units: 3, durationSeconds: 20, currency: "EUR" },
  expiresAtMs: 1500, status: "reserved", ...overrides,
});

test("reservation preflight includes usage and active reservations, exact caps allowed", () => {
  const input = reservationFixture({
    usage: { costMinor: 20, units: 1, durationSeconds: 10 },
    ledger: { version: 4, reservations: [existingReservation()] },
    candidate: { ...reservationFixture().candidate, estimate: { costMinor: 65, units: 6, durationSeconds: 70, currency: "EUR" } },
    policy: { limits: { maxCostMinor: 100, maxUnits: 10, maxDurationSeconds: 100, currency: "EUR" } },
  });
  const result = evaluateReservation(input);
  assert.equal(result.outcome, "eligible");
  assert.deepEqual(result.reserved, { costMinor: 15, units: 3, durationSeconds: 20 });
  assert.deepEqual(result.totals, { costMinor: 100, units: 10, durationSeconds: 100 });
  assert.deepEqual(result.remaining, { costMinor: 0, units: 0, durationSeconds: 0 });
});

test("active reservation pushes candidate over cost cap", () => {
  const result = evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [existingReservation({ estimate: { costMinor: 80, units: 1, durationSeconds: 1, currency: "EUR" } })] } }));
  assert.equal(result.outcome, "blocked");
  assert.deepEqual(result.reasons, ["COST_CAP_EXCEEDED"]);
});

test("same-scope idempotency replay returns original reservation and does not create another", () => {
  const old = existingReservation({ idempotencyKey: "key-1", fingerprint: "a".repeat(64), reservationId: "res-original", estimate: reservationFixture().candidate.estimate });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 9, reservations: [old] }, expectedVersion: 9 }));
  assert.equal(result.outcome, "replay");
  assert.equal(result.reservationId, "res-original");
  assert.equal(result.status, "reserved");
});

test("same idempotency key with changed fingerprint or estimate conflicts", () => {
  const old = existingReservation({ idempotencyKey: "key-1", fingerprint: "a".repeat(64), estimate: reservationFixture().candidate.estimate });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [old] } })).outcome, "replay");
  const changed = evaluateReservation(reservationFixture({ candidate: { ...reservationFixture().candidate, fingerprint: "c".repeat(64) }, ledger: { version: 4, reservations: [old] } }));
  assert.equal(changed.outcome, "conflict");
  assert.equal(changed.code, "IDEMPOTENCY_CONTENT_MISMATCH");
  const changedEstimate = evaluateReservation(reservationFixture({ candidate: { ...reservationFixture().candidate, estimate: { costMinor: 11, units: 2, durationSeconds: 30, currency: "EUR" } }, ledger: { version: 4, reservations: [old] } }));
  assert.equal(changedEstimate.outcome, "conflict");
  assert.equal(changedEstimate.code, "IDEMPOTENCY_CONTENT_MISMATCH");
});

test("same idempotency key in another tenant is isolated and does not block or reveal the foreign record", () => {
  const old = existingReservation({ idempotencyKey: "key-1", tenantId: "tenant-other", fingerprint: "a".repeat(64), estimate: reservationFixture().candidate.estimate });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [old] } }));
  assert.equal(result.outcome, "eligible");
  assert.equal("reservationId" in result, false);
});

test("stale ledger version is rejected before eligibility is returned", () => {
  const result = evaluateReservation(reservationFixture({ expectedVersion: 3 }));
  assert.equal(result.outcome, "version_conflict");
  assert.equal(result.actualVersion, 4);
});

test("expired and released reservations are excluded from current cap totals", () => {
  const expired = existingReservation({ expiresAtMs: 900 });
  const released = existingReservation({ reservationId: "res-released", idempotencyKey: "key-released", status: "released", expiresAtMs: 5000, estimate: { costMinor: 40, units: 4, durationSeconds: 40, currency: "EUR" } });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [expired, released] } }));
  assert.equal(result.outcome, "eligible");
  assert.deepEqual(result.reserved, { costMinor: 0, units: 0, durationSeconds: 0 });
});

test("expired same-key record remains replay-protected and is not recreated", () => {
  const old = existingReservation({ idempotencyKey: "key-1", fingerprint: "a".repeat(64), estimate: reservationFixture().candidate.estimate, expiresAtMs: 900 });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [old] } }));
  assert.equal(result.outcome, "replay");
  assert.equal(result.status, "expired");
});

test("reservation identifier collision is rejected within scope", () => {
  const old = existingReservation({ reservationId: "res-1", idempotencyKey: "other-key" });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [old] } }));
  assert.equal(result.outcome, "conflict");
  assert.equal(result.code, "RESERVATION_ID_COLLISION");
});

test("reservation identifier collision across scopes returns opaque scope conflict", () => {
  const old = existingReservation({ reservationId: "res-1", tenantId: "tenant-other", idempotencyKey: "other-key" });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [old] } }));
  assert.equal(result.outcome, "scope_conflict");
  assert.equal(result.code, "RESERVATION_ID_SCOPE_MISMATCH");
  assert.equal("tenantId" in result, false);
});

test("duplicate ledger idempotency keys and duplicate reservation IDs fail closed", () => {
  const one = existingReservation();
  const two = existingReservation({ reservationId: "res-2" });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [one, two] } })).outcome, "invalid");
  const three = existingReservation({ idempotencyKey: "key-other" });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [one, three] } })).outcome, "invalid");
});

test("malformed persisted records and accessor records fail closed", () => {
  const malformed = { ...existingReservation(), unknown: true };
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [malformed] } })).outcome, "invalid");
  const accessor = existingReservation();
  Object.defineProperty(accessor, "ownerId", { enumerable: true, get() { throw new Error("unsafe getter"); } });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [accessor] } })).outcome, "invalid");
});

test("reservation currency must match policy and active ledger currency", () => {
  const wrongCandidate = { ...reservationFixture().candidate, estimate: { ...reservationFixture().candidate.estimate, currency: "USD" } };
  assert.equal(evaluateReservation(reservationFixture({ candidate: wrongCandidate })).outcome, "invalid");
  const old = existingReservation({ estimate: { costMinor: 1, units: 1, durationSeconds: 1, currency: "USD" } });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [old] } })).outcome, "invalid");
});

test("unknown fields, inherited shapes and unsafe numeric totals fail closed", () => {
  const unknown = { ...reservationFixture(), extra: true };
  assert.equal(evaluateReservation(unknown).outcome, "invalid");
  const inherited = Object.create({ tenantId: "tenant-1" });
  inherited.ownerId = "owner-1";
  assert.equal(evaluateReservation(reservationFixture({ scope: inherited })).outcome, "invalid");
  const overflow = reservationFixture({ usage: { costMinor: Number.MAX_SAFE_INTEGER, units: 0, durationSeconds: 0 } });
  assert.equal(evaluateReservation(overflow).outcome, "invalid");
});

test("candidate must have bounded identifiers, fingerprint and future expiry", () => {
  const bad = { ...reservationFixture().candidate, fingerprint: "not-sha", expiresAtMs: 1000, reservationId: " " };
  const result = evaluateReservation(reservationFixture({ candidate: bad }));
  assert.equal(result.outcome, "invalid");
  assert.ok(result.codes.includes("INVALID_FINGERPRINT"));
  assert.ok(result.codes.includes("INVALID_EXPIRY"));
  assert.ok(result.codes.includes("INVALID_RESERVATION_ID"));
});

test("snapshot record count is bounded and cannot be bypassed with non-array data", () => {
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: "not-array" } })).outcome, "invalid");
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: Array(1001).fill(existingReservation()) } })).outcome, "invalid");
});

test("preflight returns eligibility only and never manufactures a reservation or side effect", () => {
  const result = evaluateReservation(reservationFixture());
  assert.equal(result.outcome, "eligible");
  assert.equal("reservation" in result, false);
  assert.equal("execute" in result, false);
  assert.equal("persist" in result, false);
});


test("reservation preflight catches hostile proxy traps and fails closed", () => {
  const hostileArray = new Proxy([], { get(target, key) { if (key === "length") throw new Error("hostile proxy"); return Reflect.get(target, key); } });
  const input = reservationFixture({ ledger: { version: 4, reservations: hostileArray } });
  assert.deepEqual(evaluateReservation(input), { outcome: "invalid", codes: ["UNSAFE_INPUT"] });
  const hostileInput = new Proxy(reservationFixture(), { ownKeys() { throw new Error("hostile input"); } });
  assert.deepEqual(evaluateReservation(hostileInput), { outcome: "invalid", codes: ["INPUT_SHAPE"] });
});

import { settleReservation } from "../src/belybuz/orbit/reservation-settlement.js";
const settlementBase = () => ({ reservation:{ reservationId:"res-1",idempotencyKey:"key-1",fingerprint:"a".repeat(64),tenantId:"tenant-1",ownerId:"owner-1",estimate:{costMinor:100,units:4,durationSeconds:60,currency:"EUR"},expiresAtMs:2000,status:"reserved",version:3 },scope:{tenantId:"tenant-1",ownerId:"owner-1"},actor:{role:"usage_meter",actorId:"meter-1",tenantId:"tenant-1",userId:null},action:"consumed",actual:{costMinor:80,units:3,durationSeconds:45,currency:"EUR"},expectedVersion:3,nowMs:1000 });
test("settlement consumes reservation with actual usage and increments version",()=>{const r=settleReservation(settlementBase());assert.equal(r.outcome,"transition");assert.equal(r.reservation.status,"consumed");assert.equal(r.reservation.version,4);assert.deepEqual(r.reservation.actual,settlementBase().actual);assert.equal(r.overrun,false)});
test("settlement detects estimate overrun but records it for reconciliation",()=>{const x=settlementBase();x.actual={costMinor:101,units:5,durationSeconds:61,currency:"EUR"};const r=settleReservation(x);assert.equal(r.outcome,"transition");assert.equal(r.overrun,true);assert.equal(r.event.overrun,true)});
test("settlement rejects cross-tenant scope and unauthorized actors",()=>{const x=settlementBase();x.actor.tenantId="tenant-other";assert.equal(settleReservation(x).outcome,"scope_conflict");const y=settlementBase();y.actor.role="owner";assert.equal(settleReservation(y).outcome,"unauthorized_or_actual_invalid")});
test("owner can release but cannot settle consumption",()=>{const x=settlementBase();x.action="released";x.actual=null;x.actor={role:"owner",actorId:"owner-1",tenantId:"tenant-1",userId:"owner-1"};assert.equal(settleReservation(x).outcome,"transition");const y={...x,actor:{...x.actor,userId:"someone-else"}};assert.equal(settleReservation(y).outcome,"unauthorized")});
test("expiry is system-only and only after deadline",()=>{const x=settlementBase();x.action="expired";x.actual=null;x.actor={role:"system_expiry",actorId:"cron-1",tenantId:"tenant-1",userId:null};assert.equal(settleReservation(x).outcome,"unauthorized_or_not_expired");x.nowMs=2000;assert.equal(settleReservation(x).outcome,"transition")});
test("settlement replay is idempotent and terminal transitions conflict",()=>{const x=settlementBase();const first=settleReservation(x);const replay={...x,reservation:first.reservation,expectedVersion:4};assert.equal(settleReservation(replay).outcome,"replay");replay.action="released";replay.actual=null;assert.equal(settleReservation(replay).outcome,"conflict")});
test("settlement fails closed on malformed/accessor records and version overflow",()=>{const x=settlementBase();x.reservation.extra=true;assert.equal(settleReservation(x).outcome,"invalid");const y=settlementBase();y.reservation.version=Number.MAX_SAFE_INTEGER;y.expectedVersion=Number.MAX_SAFE_INTEGER;assert.equal(settleReservation(y).code,"VERSION_EXHAUSTED");const z=settlementBase();Object.defineProperty(z.reservation,"ownerId",{enumerable:true,get(){throw Error("hostile")}});assert.equal(settleReservation(z).outcome,"invalid")});

test("terminal settlement replay remains idempotent when caller retries stale version",()=>{const x=settlementBase();const first=settleReservation(x);const retry={...x,reservation:first.reservation,expectedVersion:3};assert.equal(settleReservation(retry).outcome,"replay")});

test("consumed replay requires usage-meter role and matching actual payload",()=>{const x=settlementBase();const first=settleReservation(x);const stored=first.reservation;const unauthorized={...x,reservation:stored,expectedVersion:0,actor:{role:"owner",actorId:"owner-1",tenantId:"tenant-1",userId:"owner-1"}};assert.equal(settleReservation(unauthorized).outcome,"unauthorized_or_replay_invalid");const changed={...x,reservation:stored,expectedVersion:0,actual:{...x.actual,costMinor:81}};assert.equal(settleReservation(changed).outcome,"unauthorized_or_replay_invalid")});
test("released replay requires owner identity and null actual",()=>{const x=settlementBase();x.action="released";x.actual=null;x.actor={role:"owner",actorId:"owner-1",tenantId:"tenant-1",userId:"owner-1"};const first=settleReservation(x);assert.equal(first.outcome,"transition");const retry={...x,reservation:first.reservation,expectedVersion:0};assert.equal(settleReservation(retry).outcome,"replay");retry.actor={...x.actor,actorId:"not-owner"};assert.equal(settleReservation(retry).outcome,"unauthorized_or_replay_invalid");retry.actor=x.actor;retry.actual={costMinor:0,units:0,durationSeconds:0,currency:"EUR"};assert.equal(settleReservation(retry).outcome,"unauthorized_or_replay_invalid")});
test("expired replay requires system expiry role",()=>{const x=settlementBase();x.action="expired";x.actual=null;x.nowMs=2000;x.actor={role:"system_expiry",actorId:"cron-1",tenantId:"tenant-1",userId:null};const first=settleReservation(x);assert.equal(first.outcome,"transition");const retry={...x,reservation:first.reservation,expectedVersion:0};assert.equal(settleReservation(retry).outcome,"replay");retry.actor={role:"owner",actorId:"owner-1",tenantId:"tenant-1",userId:"owner-1"};assert.equal(settleReservation(retry).outcome,"unauthorized_or_replay_invalid")});
test("persisted consumed record rejects actual currency mismatch",()=>{const x=settlementBase();const first=settleReservation(x);const malformed={...first.reservation,actual:{...first.reservation.actual,currency:"USD"}};assert.equal(settleReservation({...x,reservation:malformed,expectedVersion:0}).code,"RECORD_ACTUAL_INVALID")});

import { evaluateCreatorOfferTransparency } from "../src/belybuz/orbit/creator-offer-transparency.js";
const creatorOfferFixture=()=>({offer:{offerId:"offer-1",grossMinor:10000,platformFeeMinor:500,creatorCostMinor:2000,currency:"EUR",durationMinutes:30,deadlineMs:2000000,postedAtMs:900000,requiredSkills:["text_editing","design"],deliverableCount:2,paymentTerms:"Payment within 14 days after approved delivery",riskDisclosure:"Estimated value excludes taxes and actual time may vary",earningsGuaranteed:false,manipulativeUrgency:false},policy:{allowedCurrencies:["EUR","USD"],maxFeeBps:1000,minNetMinor:1000,maxDurationMinutes:180,maxDeliverables:5,maxSkillCount:5,maxAgeMs:2592000000},nowMs:1000000});
test("Creator offer transparency computes net, fee and hourly estimate without promises",()=>{const r=evaluateCreatorOfferTransparency(creatorOfferFixture());assert.equal(r.outcome,"discovery_eligible");assert.equal(r.transparentValue.netMinor,7500);assert.equal(r.transparentValue.feeBpsCeiling,500);assert.equal(r.transparentValue.estimatedNetHourlyMinor,15000);assert.equal(r.estimatedOnly,true);assert.equal(r.earningsGuaranteed,false)});
test("Creator offer blocks excessive platform fee and nonpositive net",()=>{const x=creatorOfferFixture();x.offer.platformFeeMinor=2000;assert.ok(evaluateCreatorOfferTransparency(x).codes.includes("FEE_CAP_EXCEEDED"));const y=creatorOfferFixture();y.offer.creatorCostMinor=9500;assert.ok(evaluateCreatorOfferTransparency(y).codes.includes("NET_VALUE_NONPOSITIVE"))});
test("Creator offer blocks below-minimum net, duration and deliverable caps",()=>{const x=creatorOfferFixture();x.offer.creatorCostMinor=9000;assert.ok(evaluateCreatorOfferTransparency(x).codes.includes("NET_VALUE_TOO_LOW"));const y=creatorOfferFixture();y.offer.durationMinutes=181;assert.ok(evaluateCreatorOfferTransparency(y).codes.includes("DURATION_CAP_EXCEEDED"));const z=creatorOfferFixture();z.offer.deliverableCount=6;assert.ok(evaluateCreatorOfferTransparency(z).codes.includes("DELIVERABLE_CAP_EXCEEDED"))});
test("Creator offer blocks expired or stale postings",()=>{const x=creatorOfferFixture();x.offer.deadlineMs=1000000;assert.ok(evaluateCreatorOfferTransparency(x).codes.includes("OFFER_EXPIRED"));const y=creatorOfferFixture();y.offer.postedAtMs=0;y.policy.maxAgeMs=500000;assert.ok(evaluateCreatorOfferTransparency(y).codes.includes("OFFER_STALE"))});
test("Creator offer forbids guaranteed earnings and manipulative urgency",()=>{const x=creatorOfferFixture();x.offer.earningsGuaranteed=true;assert.ok(evaluateCreatorOfferTransparency(x).codes.includes("EARNINGS_PROMISE_FORBIDDEN"));const y=creatorOfferFixture();y.offer.manipulativeUrgency=true;assert.ok(evaluateCreatorOfferTransparency(y).codes.includes("MANIPULATIVE_URGENCY_FORBIDDEN"))});
test("Creator offer requires explicit payment terms and risk disclosure",()=>{const x=creatorOfferFixture();x.offer.paymentTerms="";assert.ok(evaluateCreatorOfferTransparency(x).codes.includes("PAYMENT_TERMS_REQUIRED"));const y=creatorOfferFixture();y.offer.riskDisclosure="";assert.ok(evaluateCreatorOfferTransparency(y).codes.includes("RISK_DISCLOSURE_REQUIRED"))});
test("Creator offer blocks disallowed currency and future posted time",()=>{const x=creatorOfferFixture();x.offer.currency="CAD";assert.deepEqual(evaluateCreatorOfferTransparency(x),{outcome:"blocked",codes:["CURRENCY_NOT_ALLOWED"]});const y=creatorOfferFixture();y.offer.postedAtMs=1000001;assert.equal(evaluateCreatorOfferTransparency(y).code,"POSTED_TIME_IN_FUTURE")});
test("Creator offer rejects malformed skills, policy and unknown fields",()=>{const x=creatorOfferFixture();x.offer.requiredSkills=["bad skill"];assert.equal(evaluateCreatorOfferTransparency(x).code,"SKILLS_INVALID");const y=creatorOfferFixture();y.policy.maxFeeBps=10001;assert.equal(evaluateCreatorOfferTransparency(y).code,"POLICY_INVALID");const z=creatorOfferFixture();z.offer.extra=1;assert.equal(evaluateCreatorOfferTransparency(z).outcome,"invalid")});
test("Creator offer rejects duplicate skills and unsafe policy currency",()=>{const x=creatorOfferFixture();x.offer.requiredSkills=["design","design"];assert.equal(evaluateCreatorOfferTransparency(x).code,"SKILLS_INVALID");const y=creatorOfferFixture();y.policy.allowedCurrencies=["EUR",4];assert.equal(evaluateCreatorOfferTransparency(y).outcome,"invalid")});
test("Creator offer rejects hourly value overflow",()=>{const x=creatorOfferFixture();x.offer.grossMinor=Number.MAX_SAFE_INTEGER;x.offer.platformFeeMinor=0;x.offer.creatorCostMinor=0;x.offer.durationMinutes=1;assert.equal(evaluateCreatorOfferTransparency(x).code,"HOURLY_VALUE_OVERFLOW")});
test("Creator offer guard fails closed on accessor and proxy input",()=>{const x=creatorOfferFixture();Object.defineProperty(x.offer,"grossMinor",{enumerable:true,get(){throw Error("blocked")}});assert.equal(evaluateCreatorOfferTransparency(x).outcome,"invalid");const y=new Proxy(creatorOfferFixture(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(evaluateCreatorOfferTransparency(y),{outcome:"invalid",code:"INPUT_SHAPE"})});

test("Creator offer fee cap exact boundary passes and one minor unit over fails",()=>{const x=creatorOfferFixture();x.policy.maxFeeBps=500;assert.equal(evaluateCreatorOfferTransparency(x).outcome,"discovery_eligible");x.offer.platformFeeMinor=501;assert.ok(evaluateCreatorOfferTransparency(x).codes.includes("FEE_CAP_EXCEEDED"))});

test("Creator offer policy rejects duplicate currency allowlist entries",()=>{const x=creatorOfferFixture();x.policy.allowedCurrencies=["EUR","EUR"];assert.equal(evaluateCreatorOfferTransparency(x).code,"POLICY_INVALID")});

test("Creator fee basis points are rounded upward to avoid under-disclosure",()=>{const x=creatorOfferFixture();x.offer.grossMinor=3;x.offer.platformFeeMinor=1;x.offer.creatorCostMinor=0;x.offer.durationMinutes=60;x.policy.maxFeeBps=10000;x.policy.minNetMinor=0;const r=evaluateCreatorOfferTransparency(x);assert.equal(r.outcome,"discovery_eligible");assert.equal(r.transparentValue.feeBpsCeiling,3334)});

import { creatorAcceptancePreflight } from "../src/belybuz/orbit/creator-acceptance-preflight.js";
const acceptanceBase=()=>({offer:{offerId:"offer-1",creatorId:"creator-1",tenantId:"tenant-1",status:"published",version:4,currency:"EUR",grossMinor:10000,feeBps:1000,netMinor:9000,termsFingerprint:"b".repeat(64),expiresAtMs:5000},scope:{tenantId:"tenant-1",requesterId:"requester-1"},actor:{role:"requester",actorId:"requester-1",tenantId:"tenant-1",userId:"requester-1"},consent:{terms:true,netDisclosure:true,riskDisclosure:true,noGuaranteeAcknowledged:true},termsFingerprint:"b".repeat(64),expectedOfferVersion:4,requestKey:"accept-req-1",nowMs:1000});
test("creator acceptance preflight produces immutable disclosure snapshot but no contract/payment",()=>{const r=creatorAcceptancePreflight(acceptanceBase());assert.equal(r.outcome,"eligible_for_separate_acceptance");assert.deepEqual(r.acceptedSnapshot,{currency:"EUR",grossMinor:10000,feeMinor:1000,netMinor:9000,feeBps:1000});assert.equal(r.executionAllowed,false);assert.equal(r.contractFinalized,false);assert.equal(r.paymentAuthorized,false)});
test("acceptance requires exact requester actor, tenant and offer scope",()=>{const x=acceptanceBase();x.actor.userId="other";assert.equal(creatorAcceptancePreflight(x).code,"SCOPE_OR_ACTOR_DENIED");const y=acceptanceBase();y.actor.actorId="other";assert.equal(creatorAcceptancePreflight(y).code,"SCOPE_OR_ACTOR_DENIED")});
test("acceptance rejects unpublished, stale-version and expired offers",()=>{const x=acceptanceBase();x.offer.status="draft";assert.equal(creatorAcceptancePreflight(x).code,"OFFER_NOT_PUBLISHED");const y=acceptanceBase();y.expectedOfferVersion=3;assert.equal(creatorAcceptancePreflight(y).code,"OFFER_VERSION_CONFLICT");const z=acceptanceBase();z.nowMs=5000;assert.equal(creatorAcceptancePreflight(z).code,"OFFER_EXPIRED")});
test("acceptance rejects changed terms and incomplete consent",()=>{const x=acceptanceBase();x.termsFingerprint="c".repeat(64);assert.equal(creatorAcceptancePreflight(x).code,"TERMS_CHANGED");const y=acceptanceBase();y.consent.riskDisclosure=false;assert.equal(creatorAcceptancePreflight(y).code,"CONSENT_INCOMPLETE")});
test("acceptance blocks zero net, invalid fee, malformed currency and overflow",()=>{const x=acceptanceBase();x.offer.netMinor=0;assert.equal(creatorAcceptancePreflight(x).code,"NONPOSITIVE_VALUE");const y=acceptanceBase();y.offer.feeBps=10001;assert.equal(creatorAcceptancePreflight(y).code,"NUMERIC_INVALID");const z=acceptanceBase();z.offer.currency="EURO";assert.equal(creatorAcceptancePreflight(z).code,"TERMS_INVALID")});
test("acceptance fails closed on unknown fields and accessors",()=>{const x=acceptanceBase();x.offer.extra="bad";assert.equal(creatorAcceptancePreflight(x).code,"SHAPE_INVALID");const y=acceptanceBase();Object.defineProperty(y.actor,"userId",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorAcceptancePreflight(y).outcome,"blocked")});

test("acceptance rejects fee-basis-point disclosure inconsistent with gross and net",()=>{const x=acceptanceBase();x.offer.feeBps=999;assert.equal(creatorAcceptancePreflight(x).code,"FEE_DISCLOSURE_MISMATCH")});

test("creator cannot accept their own offer",()=>{const x=acceptanceBase();x.scope.requesterId="creator-1";x.actor.actorId="creator-1";x.actor.userId="creator-1";assert.equal(creatorAcceptancePreflight(x).code,"SELF_ACCEPTANCE_FORBIDDEN")});

import { creatorDeliveryTransition } from "../src/belybuz/orbit/creator-delivery-lifecycle.js";
const deliveryBase=()=>({deal:{dealId:"deal-1",offerId:"offer-1",tenantId:"tenant-1",creatorId:"creator-1",requesterId:"requester-1",status:"accepted",version:1,revisionCount:0,deadlineMs:5000,termsFingerprint:"d".repeat(64),acceptedSnapshot:{currency:"EUR",grossMinor:10000,feeMinor:1000,netMinor:9000,feeBps:1000}},scope:{tenantId:"tenant-1",dealId:"deal-1"},actor:{role:"creator",actorId:"creator-1",userId:"creator-1",tenantId:"tenant-1"},action:"start_work",payload:null,expectedVersion:1,nowMs:1000});
const requesterForDelivery=x=>({...x,actor:{role:"requester",actorId:"requester-1",userId:"requester-1",tenantId:"tenant-1"}});
const deliveryPayload={deliverableFingerprint:"e".repeat(64),summaryFingerprint:"f".repeat(64)};
test("creator delivery lifecycle starts work only for creator and increments version",()=>{const r=creatorDeliveryTransition(deliveryBase());assert.equal(r.outcome,"transition");assert.equal(r.deal.status,"in_progress");assert.equal(r.deal.version,2);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false)});
test("creator submits fingerprint-bound delivery; requester can accept to terminal completed",()=>{const start=creatorDeliveryTransition(deliveryBase());const submit=creatorDeliveryTransition({...deliveryBase(),deal:start.deal,action:"submit",payload:deliveryPayload,expectedVersion:2,nowMs:1500});assert.equal(submit.outcome,"transition");assert.equal(submit.deal.status,"submitted");const accept=creatorDeliveryTransition({...deliveryBase(),deal:submit.deal,actor:requesterForDelivery(deliveryBase()).actor,action:"accept",expectedVersion:3,nowMs:2000});assert.equal(accept.outcome,"transition");assert.equal(accept.deal.status,"completed");assert.ok(accept.deal.latestDelivery);assert.equal(creatorDeliveryTransition({...deliveryBase(),deal:accept.deal,action:"cancel",expectedVersion:4}).code,"TERMINAL_STATE")});
test("requester may request bounded revision and creator can resubmit",()=>{const start=creatorDeliveryTransition(deliveryBase());const submit=creatorDeliveryTransition({...deliveryBase(),deal:start.deal,action:"submit",payload:deliveryPayload,expectedVersion:2,nowMs:1500});const revision=creatorDeliveryTransition({...deliveryBase(),deal:submit.deal,actor:requesterForDelivery(deliveryBase()).actor,action:"request_revision",payload:{revisionReasonCode:"incomplete"},expectedVersion:3,nowMs:2000});assert.equal(revision.outcome,"transition");assert.equal(revision.deal.revisionCount,1);const resubmit=creatorDeliveryTransition({...deliveryBase(),deal:revision.deal,action:"submit",payload:{deliverableFingerprint:"1".repeat(64),summaryFingerprint:"2".repeat(64)},expectedVersion:4,nowMs:2500});assert.equal(resubmit.outcome,"transition");assert.equal(resubmit.deal.status,"submitted")});
test("revision cap, invalid reason and unauthorized review fail closed",()=>{const start=creatorDeliveryTransition(deliveryBase());const submitted=creatorDeliveryTransition({...deliveryBase(),deal:start.deal,action:"submit",payload:deliveryPayload,expectedVersion:2,nowMs:1500});const x={...deliveryBase(),deal:{...submitted.deal,revisionCount:3},actor:requesterForDelivery(deliveryBase()).actor,action:"request_revision",payload:{revisionReasonCode:"other"},expectedVersion:3};assert.equal(creatorDeliveryTransition(x).code,"REVISION_NOT_ALLOWED");const y={...x,deal:submitted.deal,payload:{revisionReasonCode:"quality_issue"},actor:deliveryBase().actor};assert.equal(creatorDeliveryTransition(y).code,"REVISION_NOT_ALLOWED")});
test("delivery rejects cross-tenant actors, wrong owner and malformed fingerprint",()=>{const x=deliveryBase();x.actor.tenantId="tenant-other";assert.equal(creatorDeliveryTransition(x).code,"SCOPE_MISMATCH");const y=deliveryBase();y.actor.userId="other";assert.equal(creatorDeliveryTransition(y).code,"ACTOR_DENIED");const z={...deliveryBase(),deal:{...deliveryBase().deal,status:"in_progress",version:2},action:"submit",expectedVersion:2,payload:{deliverableFingerprint:"bad",summaryFingerprint:"f".repeat(64)}};assert.equal(creatorDeliveryTransition(z).code,"SUBMISSION_INVALID")});
test("delivery rejects stale version, invalid snapshot arithmetic and expired work",()=>{const x=deliveryBase();x.expectedVersion=0;assert.equal(creatorDeliveryTransition(x).code,"VERSION_CONFLICT");const y=deliveryBase();y.deal.acceptedSnapshot.feeMinor=1001;assert.equal(creatorDeliveryTransition(y).code,"SNAPSHOT_INVALID");const z=deliveryBase();z.nowMs=5001;assert.equal(creatorDeliveryTransition(z).code,"DEADLINE_PASSED")});
test("dispute records only allowlisted reason and cancellation is pre-work only",()=>{const start=creatorDeliveryTransition(deliveryBase());const submit=creatorDeliveryTransition({...deliveryBase(),deal:start.deal,action:"submit",payload:deliveryPayload,expectedVersion:2,nowMs:1500});const dispute=creatorDeliveryTransition({...deliveryBase(),deal:submit.deal,action:"dispute",payload:{disputeReasonCode:"quality"},expectedVersion:3,nowMs:6000});assert.equal(dispute.outcome,"transition");assert.equal(dispute.deal.status,"disputed");const cancel=creatorDeliveryTransition({...deliveryBase(),action:"cancel",actor:requesterForDelivery(deliveryBase()).actor});assert.equal(cancel.outcome,"transition");const lateCancel=creatorDeliveryTransition({...deliveryBase(),deal:start.deal,action:"cancel",expectedVersion:2});assert.equal(lateCancel.code,"CANCEL_NOT_ALLOWED")});
test("delivery guard rejects unknown fields, accessors and version overflow",()=>{const x=deliveryBase();x.deal.extra=1;assert.equal(creatorDeliveryTransition(x).code,"SHAPE_INVALID");const y=deliveryBase();y.deal.version=Number.MAX_SAFE_INTEGER;y.expectedVersion=Number.MAX_SAFE_INTEGER;assert.equal(creatorDeliveryTransition(y).code,"VERSION_EXHAUSTED");const z=deliveryBase();Object.defineProperty(z.deal,"creatorId",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorDeliveryTransition(z).outcome,"blocked")});

import { disputeReviewPreflight } from "../src/belybuz/orbit/dispute-review-preflight.js";
const disputeBase=()=>({deal:{dealId:"deal-1",tenantId:"tenant-1",creatorId:"creator-1",requesterId:"requester-1",status:"disputed",version:7,disputeReasonCode:"quality",evidenceFingerprints:["a".repeat(64),"b".repeat(64)],disputedAtMs:2000,termsFingerprint:"c".repeat(64)},scope:{tenantId:"tenant-1",dealId:"deal-1"},actor:{role:"dispute_reviewer",actorId:"reviewer-1",userId:"reviewer-1",tenantId:"tenant-1"},review:{reviewId:"review-1",reviewerId:"reviewer-1",decision:"partial",reasonCode:"quality",evidenceFingerprints:["a".repeat(64)],rationaleFingerprint:"d".repeat(64),reviewedAtMs:3000,policyVersion:"policy-v1"},expectedVersion:7,nowMs:3000});
test("independent dispute review preflight validates proposal without resolving or paying",()=>{const r=disputeReviewPreflight(disputeBase());assert.equal(r.outcome,"review_preflight_valid");assert.equal(r.dealStatusChangeAllowed,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.fundsReleaseAllowed,false);assert.equal(r.review.expectedDealVersion,7)});
test("dispute reviewer must be independent from both participants",()=>{const x=disputeBase();x.actor.actorId="creator-1";x.actor.userId="creator-1";x.review.reviewerId="creator-1";assert.equal(disputeReviewPreflight(x).code,"REVIEWER_NOT_INDEPENDENT");const y=disputeBase();y.actor.role="requester";assert.equal(disputeReviewPreflight(y).code,"REVIEWER_NOT_INDEPENDENT")});
test("review is tenant/deal scoped and version-bound",()=>{const x=disputeBase();x.scope.tenantId="tenant-other";assert.equal(disputeReviewPreflight(x).code,"SCOPE_MISMATCH");const y=disputeBase();y.expectedVersion=6;assert.equal(disputeReviewPreflight(y).code,"VERSION_CONFLICT")});
test("review references only case evidence and bounded unique fingerprints",()=>{const x=disputeBase();x.review.evidenceFingerprints=["f".repeat(64)];assert.equal(disputeReviewPreflight(x).code,"EVIDENCE_NOT_IN_CASE");const y=disputeBase();y.review.evidenceFingerprints=["a".repeat(64),"a".repeat(64)];assert.equal(disputeReviewPreflight(y).code,"RECORD_INVALID")});
test("review decision, reason and reviewer identity are allowlisted",()=>{const x=disputeBase();x.review.decision="auto_pay";assert.equal(disputeReviewPreflight(x).code,"DECISION_INVALID");const y=disputeBase();y.review.reviewerId="other";assert.equal(disputeReviewPreflight(y).code,"REVIEWER_NOT_INDEPENDENT")});
test("review time is trusted, exact and not before dispute",()=>{const x=disputeBase();x.review.reviewedAtMs=2999;assert.equal(disputeReviewPreflight(x).code,"REVIEW_TIME_INVALID");const y=disputeBase();y.nowMs=4000;assert.equal(disputeReviewPreflight(y).code,"REVIEW_TIME_INVALID")});
test("review requires disputed state and safe version",()=>{const x=disputeBase();x.deal.status="submitted";assert.equal(disputeReviewPreflight(x).code,"DEAL_NOT_DISPUTED");const y=disputeBase();y.deal.version=Number.MAX_SAFE_INTEGER;y.expectedVersion=Number.MAX_SAFE_INTEGER;assert.equal(disputeReviewPreflight(y).code,"VERSION_EXHAUSTED")});
test("dispute review fails closed on unknown fields and hostile accessors",()=>{const x=disputeBase();x.review.extra=true;assert.equal(disputeReviewPreflight(x).code,"SHAPE_INVALID");const y=disputeBase();Object.defineProperty(y.actor,"tenantId",{enumerable:true,get(){throw Error("hostile")}});assert.equal(disputeReviewPreflight(y).outcome,"blocked")});

import { creatorOpportunityMatch } from "../src/belybuz/orbit/creator-opportunity-match.js";
const opportunityBase=()=>({offer:{offerId:"offer-1",tenantId:"tenant-1",status:"published",visibility:"public",currency:"EUR",netMinor:5000,durationMinutes:30,requiredSkills:["design","copywriting"],category:"creator_design",deadlineMs:5000,termsFingerprint:"a".repeat(64)},creator:{creatorId:"creator-1",tenantId:"tenant-1",discoverable:true,verifiedSkills:["design","copywriting"],currencies:["EUR","USD"],categoryIds:["creator_design"],minimumNetMinor:3000,maximumDurationMinutes:60,availableUntilMs:6000},scope:{tenantId:"tenant-1"},nowMs:1000});
test("creator opportunity match uses transparent objective eligibility and no ranking",()=>{const r=creatorOpportunityMatch(opportunityBase());assert.equal(r.outcome,"eligible");assert.equal(r.ranked,false);assert.equal(r.score,null);assert.equal(r.profileDisclosure,false);assert.equal(r.executionAllowed,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.creatorId,"creator-1")});
test("creator opportunity rejects non-public or unavailable offer/profile",()=>{const x=opportunityBase();x.offer.visibility="internal";assert.equal(creatorOpportunityMatch(x).code,"OFFER_NOT_PUBLIC");const y=opportunityBase();y.creator.discoverable=false;assert.equal(creatorOpportunityMatch(y).code,"CREATOR_NOT_DISCOVERABLE")});
test("creator opportunity requires verified required skills",()=>{const x=opportunityBase();x.creator.verifiedSkills=["design"];const r=creatorOpportunityMatch(x);assert.equal(r.outcome,"not_eligible");assert.ok(r.reasons.includes("VERIFIED_SKILLS_MISSING"))});
test("creator opportunity respects minimum net, duration, currency and category",()=>{const x=opportunityBase();x.offer.netMinor=2000;x.offer.durationMinutes=90;x.offer.currency="CAD";x.offer.category="other";const r=creatorOpportunityMatch(x);assert.deepEqual(r.reasons,["CURRENCY_UNSUPPORTED","NET_BELOW_CREATOR_MINIMUM","DURATION_TOO_LONG","CATEGORY_MISMATCH"])});
test("creator opportunity rejects expired offer or unavailable creator",()=>{const x=opportunityBase();x.nowMs=5000;assert.ok(creatorOpportunityMatch(x).reasons.includes("OFFER_EXPIRED"));const y=opportunityBase();y.nowMs=6000;assert.ok(creatorOpportunityMatch(y).reasons.includes("CREATOR_UNAVAILABLE"))});
test("creator opportunity enforces tenant isolation and exact schema",()=>{const x=opportunityBase();x.scope.tenantId="tenant-other";assert.equal(creatorOpportunityMatch(x).code,"TENANT_SCOPE_MISMATCH");const y=opportunityBase();y.offer.extra="secret";assert.equal(creatorOpportunityMatch(y).code,"SHAPE_INVALID")});
test("creator opportunity rejects duplicate, malformed and unbounded skill lists",()=>{const x=opportunityBase();x.offer.requiredSkills=["design","design"];assert.equal(creatorOpportunityMatch(x).code,"PROFILE_OR_OFFER_INVALID");const y=opportunityBase();y.creator.currencies=["EUR",4];assert.equal(creatorOpportunityMatch(y).outcome,"blocked");const z=opportunityBase();z.offer.requiredSkills=Array(31).fill("skill");assert.equal(creatorOpportunityMatch(z).outcome,"blocked")});
test("creator opportunity guard fails closed on accessor and hostile proxy",()=>{const x=opportunityBase();Object.defineProperty(x.creator,"minimumNetMinor",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorOpportunityMatch(x).outcome,"blocked");const y=new Proxy(opportunityBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(creatorOpportunityMatch(y),{outcome:"blocked",code:"INPUT_SHAPE"})});

import { creatorPayoutReadiness } from "../src/belybuz/orbit/creator-payout-readiness.js";
const payoutBase=()=>({deal:{dealId:"deal-1",tenantId:"tenant-1",creatorId:"creator-1",requesterId:"requester-1",status:"completed",acceptedSnapshot:{currency:"EUR",grossMinor:10000,feeMinor:1000,netMinor:9000,feeBps:1000},completedAtMs:2000},scope:{tenantId:"tenant-1",dealId:"deal-1"},settlement:{settlementId:"settle-1",dealId:"deal-1",tenantId:"tenant-1",creatorId:"creator-1",status:"reconciled",version:4,currency:"EUR",grossMinor:10000,feeMinor:1000,netMinor:9000,ledgerFingerprint:"a".repeat(64),idempotencyKey:"payout-key-1",reconciledAtMs:2500},risk:{verificationStatus:"verified",destinationStatus:"verified",disputeStatus:"none",holdFlags:[],destinationFingerprint:"b".repeat(64)},approval:{reviewId:"review-1",reviewerId:"finance-1",decision:"approve_payout_review",approved:true,policyVersion:"policy-v1",approvalFingerprint:"c".repeat(64),reviewedAtMs:3000,expiresAtMs:10000},actor:{role:"finance_reviewer",actorId:"finance-1",userId:"finance-1",tenantId:"tenant-1"},nowMs:3500});
test("payout readiness produces external-review candidate but never transfer authorization",()=>{const r=creatorPayoutReadiness(payoutBase());assert.equal(r.outcome,"eligible_for_external_payment_review");assert.equal(r.netMinor,9000);assert.equal(r.transferAuthorized,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false)});
test("payout readiness requires completed deal and reconciled ledger",()=>{const x=payoutBase();x.deal.status="submitted";assert.equal(creatorPayoutReadiness(x).code,"DEAL_OR_LEDGER_NOT_RECONCILED");const y=payoutBase();y.settlement.status="pending";assert.equal(creatorPayoutReadiness(y).code,"DEAL_OR_LEDGER_NOT_RECONCILED")});
test("payout readiness binds exact tenant, deal and creator scope",()=>{const x=payoutBase();x.scope.tenantId="tenant-other";assert.equal(creatorPayoutReadiness(x).code,"SCOPE_MISMATCH");const y=payoutBase();y.settlement.creatorId="other";assert.equal(creatorPayoutReadiness(y).code,"SCOPE_MISMATCH")});
test("payout readiness requires exact accepted snapshot reconciliation",()=>{const x=payoutBase();x.settlement.feeMinor=1001;x.settlement.netMinor=8999;assert.equal(creatorPayoutReadiness(x).code,"SETTLEMENT_SNAPSHOT_MISMATCH");const y=payoutBase();y.deal.acceptedSnapshot.feeBps=999;assert.equal(creatorPayoutReadiness(y).code,"SNAPSHOT_FEE_INVALID")});
test("payout readiness blocks risk holds, unresolved disputes and unverified destination",()=>{const x=payoutBase();x.risk.holdFlags=["manual_review"];assert.equal(creatorPayoutReadiness(x).code,"RISK_HOLD");const y=payoutBase();y.risk.disputeStatus="open";assert.equal(creatorPayoutReadiness(y).code,"RISK_HOLD");const z=payoutBase();z.risk.destinationStatus="pending";assert.equal(creatorPayoutReadiness(z).code,"RISK_HOLD")});
test("payout approval requires independent authenticated finance reviewer",()=>{const x=payoutBase();x.actor.role="creator";assert.equal(creatorPayoutReadiness(x).code,"APPROVAL_INVALID");const y=payoutBase();y.approval.reviewerId="creator-1";y.actor.actorId="creator-1";y.actor.userId="creator-1";assert.equal(creatorPayoutReadiness(y).code,"APPROVAL_INVALID")});
test("payout approval must be fresh, unexpired and ledger precede completion",()=>{const x=payoutBase();x.approval.reviewedAtMs=0;x.nowMs=86404000;assert.equal(creatorPayoutReadiness(x).code,"APPROVAL_STALE");const y=payoutBase();y.nowMs=10000;assert.equal(creatorPayoutReadiness(y).code,"APPROVAL_STALE");const z=payoutBase();z.settlement.reconciledAtMs=1000;assert.equal(creatorPayoutReadiness(z).code,"LEDGER_TIME_INVALID")});
test("payout readiness fails closed on malformed/accessor and overflow data",()=>{const x=payoutBase();x.deal.extra=1;assert.equal(creatorPayoutReadiness(x).code,"SHAPE_INVALID");const y=payoutBase();y.settlement.feeMinor=Number.MAX_SAFE_INTEGER;assert.equal(creatorPayoutReadiness(y).code,"SETTLEMENT_AMOUNT_INVALID");const z=payoutBase();Object.defineProperty(z.approval,"approved",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorPayoutReadiness(z).outcome,"blocked")});

import { creatorDiscoveryConsent } from "../src/belybuz/orbit/creator-discovery-consent.js";
const discoveryConsentBase=()=>({consent:{consentId:"consent-1",creatorId:"creator-1",tenantId:"tenant-1",purpose:"opportunity_discovery",discoverable:true,policyVersion:"privacy-v1",consentFingerprint:"d".repeat(64),grantedAtMs:1000,expiresAtMs:10000,revokedAtMs:null},scope:{creatorId:"creator-1",tenantId:"tenant-1",purpose:"opportunity_discovery"},actor:{role:"creator",actorId:"creator-1",userId:"creator-1",tenantId:"tenant-1"},nowMs:2000});
test("discovery consent valid is purpose-limited and never discloses or ranks",()=>{const r=creatorDiscoveryConsent(discoveryConsentBase());assert.equal(r.outcome,"consent_valid");assert.equal(r.profileDisclosure,false);assert.equal(r.matchingAllowed,false);assert.equal(r.rankingAllowed,false);assert.equal(r.executionAllowed,false)});
test("discovery consent requires explicit opt-in and blocks revocation",()=>{const x=discoveryConsentBase();x.consent.discoverable=false;assert.equal(creatorDiscoveryConsent(x).code,"CONSENT_NOT_GRANTED");const y=discoveryConsentBase();y.consent.revokedAtMs=1500;assert.equal(creatorDiscoveryConsent(y).code,"CONSENT_REVOKED")});
test("discovery consent is expiry-bounded and rejects future grant",()=>{const x=discoveryConsentBase();x.nowMs=10000;assert.equal(creatorDiscoveryConsent(x).code,"CONSENT_EXPIRED_OR_INVALID");const y=discoveryConsentBase();y.consent.grantedAtMs=3000;assert.equal(creatorDiscoveryConsent(y).code,"CONSENT_EXPIRED_OR_INVALID")});
test("discovery consent binds exact tenant, creator and purpose",()=>{const x=discoveryConsentBase();x.scope.tenantId="tenant-other";assert.equal(creatorDiscoveryConsent(x).code,"SCOPE_MISMATCH");const y=discoveryConsentBase();y.scope.purpose="profile_export";assert.equal(creatorDiscoveryConsent(y).code,"PURPOSE_MISMATCH")});
test("discovery consent requires creator actor identity",()=>{const x=discoveryConsentBase();x.actor.role="admin";assert.equal(creatorDiscoveryConsent(x).code,"ACTOR_INVALID");const y=discoveryConsentBase();y.actor.userId="other";assert.equal(creatorDiscoveryConsent(y).code,"ACTOR_INVALID")});
test("discovery consent fails closed on unknown fields and malformed fingerprint",()=>{const x=discoveryConsentBase();x.consent.extra=true;assert.equal(creatorDiscoveryConsent(x).code,"SHAPE_INVALID");const y=discoveryConsentBase();y.consent.consentFingerprint="bad";assert.equal(creatorDiscoveryConsent(y).code,"IDENTITY_INVALID")});
test("discovery consent rejects accessor and hostile proxy inputs",()=>{const x=discoveryConsentBase();Object.defineProperty(x.consent,"discoverable",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorDiscoveryConsent(x).outcome,"blocked");const y=new Proxy(discoveryConsentBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(creatorDiscoveryConsent(y),{outcome:"blocked",code:"INPUT_SHAPE"})});

import { creatorDiscoveryQuerySafety } from "../src/belybuz/orbit/creator-discovery-query-safety.js";
const querySafetyBase=()=>({query:{text:"design tools",filters:[{key:"category",value:"design"}],requestId:"req-1"},scope:{tenantId:"tenant-1",purpose:"opportunity_discovery"},actor:{role:"creator",actorId:"creator-1",userId:"creator-1",tenantId:"tenant-1"},budget:{windowStartedAtMs:1000,windowEndsAtMs:10000,requestsUsed:2,requestsLimit:10,dailyUnitsUsed:3,dailyUnitsLimit:20,lastRequestAtMs:1500},nowMs:2500});
test("discovery query preflight normalizes and never executes search",()=>{const r=creatorDiscoveryQuerySafety(querySafetyBase());assert.equal(r.outcome,"query_preflight_valid");assert.equal(r.normalizedQuery,"design tools");assert.equal(r.searchExecuted,false);assert.equal(r.rankingAllowed,false);assert.equal(r.matchingAllowed,false);assert.equal(r.executionAllowed,false)});
test("discovery query rejects contact information and control characters",()=>{const x=querySafetyBase();x.query.text="person@example.com";assert.equal(creatorDiscoveryQuerySafety(x).code,"PERSONAL_CONTACT_DATA");const y=querySafetyBase();y.query.text="abc\u0001def";assert.equal(creatorDiscoveryQuerySafety(y).code,"QUERY_LENGTH_OR_CONTROL")});
test("discovery query limits length, complexity and filters",()=>{const x=querySafetyBase();x.query.text="one two three four five six seven eight nine";assert.equal(creatorDiscoveryQuerySafety(x).code,"QUERY_TOO_COMPLEX");const y=querySafetyBase();y.query.filters=Array(9).fill({key:"tag",value:"x"});assert.equal(creatorDiscoveryQuerySafety(y).code,"FILTERS_INVALID")});
test("discovery query rejects sensitive and duplicate filters",()=>{const x=querySafetyBase();x.query.filters=[{key:"religion",value:"x"}];assert.equal(creatorDiscoveryQuerySafety(x).code,"FILTER_NOT_ALLOWED");const y=querySafetyBase();y.query.filters=[{key:"category",value:"a"},{key:"category",value:"b"}];assert.equal(creatorDiscoveryQuerySafety(y).code,"FILTER_NOT_ALLOWED")});
test("discovery query enforces scope and actor",()=>{const x=querySafetyBase();x.scope.tenantId="tenant-other";assert.equal(creatorDiscoveryQuerySafety(x).code,"SCOPE_MISMATCH");const y=querySafetyBase();y.actor.role="admin";assert.equal(creatorDiscoveryQuerySafety(y).code,"ACTOR_INVALID")});
test("discovery query quota and cooldown fail closed",()=>{const x=querySafetyBase();x.budget.requestsUsed=10;assert.equal(creatorDiscoveryQuerySafety(x).code,"QUOTA_EXHAUSTED");const y=querySafetyBase();y.budget.lastRequestAtMs=2000;assert.equal(creatorDiscoveryQuerySafety(y).code,"COOLDOWN")});
test("discovery query rejects invalid window, budget and hostile inputs",()=>{const x=querySafetyBase();x.nowMs=10000;assert.equal(creatorDiscoveryQuerySafety(x).code,"BUDGET_WINDOW_INVALID");const y=querySafetyBase();y.budget.requestsLimit=-1;assert.equal(creatorDiscoveryQuerySafety(y).code,"BUDGET_INVALID");const z=querySafetyBase();Object.defineProperty(z.query,"text",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorDiscoveryQuerySafety(z).outcome,"blocked");const p=new Proxy(querySafetyBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(creatorDiscoveryQuerySafety(p),{outcome:"blocked",code:"INPUT_SHAPE"})});

import { trustEvidenceEligibility } from "../src/belybuz/trust/trust-evidence-eligibility.js";
const trustBase=()=>({evidence:[{evidenceId:"e-1",creatorId:"creator-1",tenantId:"tenant-1",type:"completed_delivery",outcome:"accepted",verified:true,independentVerifierId:"reviewer-1",disputeState:"none",fingerprint:"a".repeat(64),completedAtMs:1000,recordedAtMs:1500}],scope:{creatorId:"creator-1",tenantId:"tenant-1",purpose:"trust_evidence_review"},actor:{role:"creator",actorId:"creator-1",userId:"creator-1",tenantId:"tenant-1"},nowMs:2000});
test("trust evidence eligibility validates and does not score or badge",()=>{const r=trustEvidenceEligibility(trustBase());assert.equal(r.outcome,"evidence_eligibility_checked");assert.equal(r.eligibleCount,1);assert.equal(r.trustScoreComputed,false);assert.equal(r.rankingAllowed,false);assert.equal(r.publicBadgeIssued,false);assert.equal(r.profileDisclosure,false);assert.equal(r.executionAllowed,false)});
test("trust evidence rejects unverified, disputed and non-independent evidence",()=>{const x=trustBase();x.evidence[0].verified=false;assert.equal(trustEvidenceEligibility(x).code,"EVIDENCE_NOT_QUALIFIED");const y=trustBase();y.evidence[0].disputeState="open";assert.equal(trustEvidenceEligibility(y).code,"EVIDENCE_NOT_QUALIFIED");const z=trustBase();z.evidence[0].independentVerifierId="creator-1";assert.equal(trustEvidenceEligibility(z).code,"EVIDENCE_NOT_QUALIFIED")});
test("trust evidence binds creator and tenant",()=>{const x=trustBase();x.evidence[0].tenantId="tenant-other";assert.equal(trustEvidenceEligibility(x).code,"EVIDENCE_SCOPE_MISMATCH");const y=trustBase();y.scope.purpose="public_score";assert.equal(trustEvidenceEligibility(y).code,"SCOPE_MISMATCH")});
test("trust evidence rejects duplicate identifiers",()=>{const x=trustBase();x.evidence.push({...x.evidence[0]});assert.equal(trustEvidenceEligibility(x).code,"DUPLICATE_EVIDENCE")});
test("trust evidence accepts only narrow evidence types and accepted outcomes",()=>{const x=trustBase();x.evidence[0].type="likes";assert.equal(trustEvidenceEligibility(x).code,"EVIDENCE_NOT_QUALIFIED");const y=trustBase();y.evidence[0].outcome="rejected";assert.equal(trustEvidenceEligibility(y).code,"EVIDENCE_NOT_QUALIFIED")});
test("trust evidence timestamp and fingerprint validation",()=>{const x=trustBase();x.evidence[0].recordedAtMs=3000;assert.equal(trustEvidenceEligibility(x).code,"EVIDENCE_TIME_INVALID");const y=trustBase();y.evidence[0].fingerprint="bad";assert.equal(trustEvidenceEligibility(y).code,"EVIDENCE_INVALID")});
test("trust evidence fails closed on malformed/accessor/proxy input",()=>{const x=trustBase();Object.defineProperty(x.evidence[0],"verified",{enumerable:true,get(){throw Error("hostile")}});assert.equal(trustEvidenceEligibility(x).code,"EVIDENCE_SHAPE");const y=new Proxy(trustBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(trustEvidenceEligibility(y),{outcome:"blocked",code:"INPUT_SHAPE"})});

import { opportunitySourceProvenance } from "../src/belybuz/orbit/opportunity-source-provenance.js";
const sourceProvenanceBase=()=>({records:[{recordId:"source-1",opportunityId:"opportunity-1",tenantId:"tenant-1",sourceKind:"official_public",accessBasis:"public_source",sourceOwnerId:"publisher-1",sourceStatus:"active",rightsStatus:"verified",verificationStatus:"verified",verifierId:"reviewer-1",sourceFingerprint:"a".repeat(64),contentFingerprint:"b".repeat(64),attributionFingerprint:"c".repeat(64),publishedAtMs:1000,observedAtMs:1500,expiresAtMs:100000}],scope:{tenantId:"tenant-1",purpose:"opportunity_source_preflight"},actor:{role:"source_reviewer",actorId:"reviewer-2",tenantId:"tenant-1"},nowMs:2000});
test("ORBIT source provenance validates metadata only and never fetches or matches",()=>{const r=opportunitySourceProvenance(sourceProvenanceBase());assert.equal(r.outcome,"source_provenance_preflight_valid");assert.equal(r.eligibleCount,1);assert.equal(r.sourceProofRequired,true);assert.equal(r.externalFetchPerformed,false);assert.equal(r.opportunityCreated,false);assert.equal(r.matchingAllowed,false);assert.equal(r.rankingAllowed,false);assert.equal(r.creatorProfileDisclosure,false);assert.equal(r.sourceDisclosure,false);assert.equal(r.executionAllowed,false)});
test("source kind and access basis must be compatible",()=>{const x=sourceProvenanceBase();x.records[0].accessBasis="partner_contract";assert.equal(opportunitySourceProvenance(x).code,"SOURCE_BASIS_MISMATCH");const y=sourceProvenanceBase();y.records[0].sourceKind="creator_submitted";assert.equal(opportunitySourceProvenance(y).code,"SOURCE_BASIS_MISMATCH")});
test("source must be active, rights-cleared and independently verified",()=>{const x=sourceProvenanceBase();x.records[0].rightsStatus="pending";assert.equal(opportunitySourceProvenance(x).code,"SOURCE_NOT_QUALIFIED");const y=sourceProvenanceBase();y.records[0].sourceStatus="blocked";assert.equal(opportunitySourceProvenance(y).code,"SOURCE_NOT_QUALIFIED");const z=sourceProvenanceBase();z.records[0].verifierId="publisher-1";assert.equal(opportunitySourceProvenance(z).code,"SOURCE_NOT_QUALIFIED")});
test("source provenance reviewer is independent from source owner and verifier",()=>{const x=sourceProvenanceBase();x.actor.actorId="publisher-1";assert.equal(opportunitySourceProvenance(x).code,"SOURCE_REVIEWER_NOT_INDEPENDENT");const y=sourceProvenanceBase();y.actor.actorId="reviewer-1";assert.equal(opportunitySourceProvenance(y).code,"SOURCE_REVIEWER_NOT_INDEPENDENT")});
test("source provenance enforces tenant, purpose and reviewer scope",()=>{const x=sourceProvenanceBase();x.records[0].tenantId="tenant-other";assert.equal(opportunitySourceProvenance(x).code,"TENANT_SCOPE_MISMATCH");const y=sourceProvenanceBase();y.scope.purpose="creator_discovery";assert.equal(opportunitySourceProvenance(y).code,"SCOPE_OR_ACTOR_INVALID");const z=sourceProvenanceBase();z.actor.role="creator";assert.equal(opportunitySourceProvenance(z).code,"SCOPE_OR_ACTOR_INVALID")});
test("source provenance rejects stale, future and expired source timestamps",()=>{const x=sourceProvenanceBase();x.nowMs=7*24*60*60*1000+2000;x.records[0].expiresAtMs=60*24*60*60*1000;assert.equal(opportunitySourceProvenance(x).code,"SOURCE_TIME_INVALID");const y=sourceProvenanceBase();y.records[0].publishedAtMs=10000000;y.records[0].observedAtMs=10000000;y.records[0].expiresAtMs=20000000;assert.equal(opportunitySourceProvenance(y).code,"SOURCE_TIME_INVALID");const z=sourceProvenanceBase();z.records[0].expiresAtMs=2000;assert.equal(opportunitySourceProvenance(z).code,"SOURCE_TIME_INVALID")});
test("source provenance rejects duplicate record and source/content fingerprints",()=>{const x=sourceProvenanceBase();x.records.push({...x.records[0],recordId:"source-2",sourceFingerprint:"d".repeat(64)});assert.equal(opportunitySourceProvenance(x).code,"DUPLICATE_SOURCE");const y=sourceProvenanceBase();y.records.push({...y.records[0],recordId:"source-2",sourceFingerprint:"d".repeat(64)});assert.equal(opportunitySourceProvenance(y).code,"DUPLICATE_SOURCE");const z=sourceProvenanceBase();z.records.push({...z.records[0],recordId:"source-2",contentFingerprint:"e".repeat(64)});assert.equal(opportunitySourceProvenance(z).code,"DUPLICATE_SOURCE")});
test("source provenance validates exact schema, fingerprints and array bounds",()=>{const x=sourceProvenanceBase();x.records[0].extra=true;assert.equal(opportunitySourceProvenance(x).code,"RECORD_SHAPE_INVALID");const y=sourceProvenanceBase();y.records[0].attributionFingerprint="bad";assert.equal(opportunitySourceProvenance(y).code,"RECORD_INVALID");const z=sourceProvenanceBase();z.records=Array(26).fill(z.records[0]);assert.equal(opportunitySourceProvenance(z).code,"SHAPE_INVALID")});
test("source provenance fails closed on accessor and hostile proxy inputs",()=>{const x=sourceProvenanceBase();Object.defineProperty(x.records[0],"rightsStatus",{enumerable:true,get(){throw Error("hostile")}});assert.equal(opportunitySourceProvenance(x).code,"RECORD_SHAPE_INVALID");const y=new Proxy(sourceProvenanceBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(opportunitySourceProvenance(y),{outcome:"blocked",code:"INPUT_SHAPE"});const z=sourceProvenanceBase();z.records=new Proxy(z.records,{ownKeys(){throw Error("hostile")}});assert.equal(opportunitySourceProvenance(z).outcome,"blocked")});

import { creatorAppealSubmissionPreflight } from "../src/belybuz/orbit/creator-appeal-submission.js";
const appealBase={priorAppeals:[],decision:{decisionId:"decision1",creatorId:"creator1",tenantId:"tenant1",decisionType:"opportunity_rejection",decisionStatus:"finalized",decisionVersion:"v2",decisionFingerprint:"a".repeat(64),decidedAtMs:1000,appealable:true},appeal:{appealId:"appeal1",decisionId:"decision1",creatorId:"creator1",tenantId:"tenant1",decisionFingerprint:"a".repeat(64),appealFingerprint:"b".repeat(64),reasonCode:"decision_error",submittedAtMs:2000,evidenceFingerprints:["c".repeat(64)]},scope:{creatorId:"creator1",tenantId:"tenant1",purpose:"creator_appeal_submission_preflight"},actor:{role:"creator",actorId:"creator1",userId:"creator1",tenantId:"tenant1"},nowMs:3000};
test("appeal preflight allows correctly scoped submission without adjudication",()=>{const r=creatorAppealSubmissionPreflight(appealBase);assert.equal(r.outcome,"appeal_submission_preflight_eligible");assert.equal(r.reviewRequired,true);assert.equal(r.reviewerAssigned,false);assert.equal(r.adjudicationPerformed,false);assert.equal(r.appealPersisted,false);assert.equal(r.executionAllowed,false);});
test("appeal preflight blocks non-appealable decision",()=>{const x=structuredClone(appealBase);x.decision.appealable=false;assert.equal(creatorAppealSubmissionPreflight(x).code,"DECISION_NOT_APPEALABLE");});
test("appeal preflight blocks wrong decision fingerprint",()=>{const x=structuredClone(appealBase);x.appeal.decisionFingerprint="d".repeat(64);assert.equal(creatorAppealSubmissionPreflight(x).code,"DECISION_BINDING_MISMATCH");});
test("appeal preflight blocks creator and tenant mismatch",()=>{const x=structuredClone(appealBase);x.appeal.creatorId="other";assert.equal(creatorAppealSubmissionPreflight(x).code,"DECISION_BINDING_MISMATCH");});
test("appeal preflight blocks wrong actor",()=>{const x=structuredClone(appealBase);x.actor.role="admin";assert.equal(creatorAppealSubmissionPreflight(x).code,"SCOPE_OR_ACTOR_MISMATCH");});
test("appeal preflight blocks late appeal",()=>{const x=structuredClone(appealBase);x.nowMs=x.decision.decidedAtMs+31*24*60*60*1000;assert.equal(creatorAppealSubmissionPreflight(x).code,"APPEAL_WINDOW_OR_REASON_INVALID");});
test("appeal preflight blocks duplicate evidence fingerprints",()=>{const x=structuredClone(appealBase);x.appeal.evidenceFingerprints.push(x.appeal.evidenceFingerprints[0]);assert.equal(creatorAppealSubmissionPreflight(x).code,"DUPLICATE_EVIDENCE");});
test("appeal preflight blocks unknown reason and hostile objects",()=>{const x=structuredClone(appealBase);x.appeal.reasonCode="manipulate";assert.equal(creatorAppealSubmissionPreflight(x).code,"APPEAL_WINDOW_OR_REASON_INVALID");const p=new Proxy(appealBase,{get(){throw new Error("hostile")}});assert.equal(creatorAppealSubmissionPreflight(p).code,"UNSAFE_INPUT");});

test("appeal preflight blocks a second appeal for the same decision version",()=>{const x=structuredClone(appealBase);x.priorAppeals.push({appealId:"old1",decisionId:"decision1",creatorId:"creator1",tenantId:"tenant1",decisionVersion:"v2",appealFingerprint:"d".repeat(64),status:"closed"});assert.equal(creatorAppealSubmissionPreflight(x).code,"APPEAL_ALREADY_EXISTS_FOR_DECISION_VERSION");});
test("appeal preflight treats exact replay as idempotent and non-mutating",()=>{const x=structuredClone(appealBase);x.priorAppeals.push({appealId:"appeal1",decisionId:"decision1",creatorId:"creator1",tenantId:"tenant1",decisionVersion:"v2",appealFingerprint:"b".repeat(64),status:"pending"});const r=creatorAppealSubmissionPreflight(x);assert.equal(r.outcome,"appeal_submission_idempotent_replay");assert.equal(r.appealPersisted,false);assert.equal(r.executionAllowed,false);});
test("appeal preflight rejects conflicting appeal idempotency replay",()=>{const x=structuredClone(appealBase);x.priorAppeals.push({appealId:"appeal1",decisionId:"decision1",creatorId:"creator1",tenantId:"tenant1",decisionVersion:"v2",appealFingerprint:"d".repeat(64),status:"pending"});assert.equal(creatorAppealSubmissionPreflight(x).code,"APPEAL_IDEMPOTENCY_CONFLICT");});

test("appeal replay conflicts when the prior record is bound to another decision version",()=>{const x=structuredClone(appealBase);x.priorAppeals.push({appealId:"appeal1",decisionId:"decision1",creatorId:"creator1",tenantId:"tenant1",decisionVersion:"v1",appealFingerprint:"b".repeat(64),status:"pending"});assert.equal(creatorAppealSubmissionPreflight(x).code,"APPEAL_IDEMPOTENCY_CONFLICT");});


import { creatorDataRightsRequestPreflight as dataRightsPreflight } from "../src/belybuz/orbit/creator-data-rights-request-preflight.js";
const dataRightsBase=()=>{const nowMs=1000000000;return {request:{requestId:"rights-1",subjectId:"subject-1",tenantId:"tenant-1",subjectType:"individual",rightType:"access",status:"submitted",receivedAtMs:nowMs-24*60*60*1000,deadlineAtMs:nowMs+20*24*60*60*1000,requestFingerprint:"a".repeat(64),identityProofFingerprint:"b".repeat(64),policyId:"privacy-policy-1",policyVersion:"v2",policyFingerprint:"c".repeat(64),jurisdiction:"FR",purpose:"creator_data_rights_request_preflight"},identity:{subjectId:"subject-1",tenantId:"tenant-1",actorId:"subject-1",verifierId:"privacy-reviewer-1",verifierRole:"privacy_officer",verificationStatus:"verified",method:"reauthenticated_session",proofFingerprint:"b".repeat(64),verifiedAtMs:nowMs-5*60*1000,expiresAtMs:nowMs+20*60*1000,representativeAuthorized:false,representativeFingerprint:null,conflictFree:true},policy:{policyId:"privacy-policy-1",version:"v2",fingerprint:"c".repeat(64),jurisdiction:"FR",active:true,allowedRights:["access","portability","rectification","erasure","restriction","objection"],maxResponseDays:30,dataClassAllowlist:["profile","account","content","transactions"],reviewRequired:true,expiresAtMs:nowMs+60*60*1000},inventory:[{recordFingerprint:"d".repeat(64),dataClass:"profile",subjectId:"subject-1",tenantId:"tenant-1",classification:"profile",exportable:true,thirdPartyPresent:false,specialCategory:false,legalHoldStatus:"none",retentionRequired:false,action:"include",updatedAtMs:nowMs-1000},{recordFingerprint:"e".repeat(64),dataClass:"health",subjectId:"subject-1",tenantId:"tenant-1",classification:"sensitive",exportable:false,thirdPartyPresent:false,specialCategory:true,legalHoldStatus:"active",retentionRequired:true,action:"review",updatedAtMs:nowMs-1000}],scope:{requestId:"rights-1",subjectId:"subject-1",tenantId:"tenant-1",actorId:"subject-1",purpose:"creator_data_rights_request_preflight"},nowMs};};
test("data-rights preflight validates envelope and returns only aggregate counts",()=>{const r=dataRightsPreflight(dataRightsBase());assert.equal(r.outcome,"creator_data_rights_request_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.inventoryCount,2);assert.equal(r.eligibleRecordCount,1);assert.equal(r.reviewRecordCount,1);assert.equal(r.excludedRecordCount,0);assert.equal(r.reviewRequired,true);assert.equal(r.identityVerified,false);assert.equal(r.policyVerified,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.auditWritten,false);assert.equal(r.executionAllowed,false);});
test("request and scope subject, tenant, actor and purpose are bound",()=>{const x=dataRightsBase();x.request.tenantId="tenant-other";assert.equal(dataRightsPreflight(x).code,"IDENTITY_VERIFICATION_METADATA_INVALID");const y=dataRightsBase();y.scope.subjectId="subject-other";assert.equal(dataRightsPreflight(y).code,"SCOPE_MISMATCH");const z=dataRightsBase();z.scope.actorId="actor-other";assert.equal(dataRightsPreflight(z).code,"IDENTITY_VERIFICATION_METADATA_INVALID");});
test("identity proof status, method, verifier independence and freshness are strict",()=>{const x=dataRightsBase();x.identity.verificationStatus="unverified";assert.equal(dataRightsPreflight(x).code,"IDENTITY_VERIFICATION_METADATA_INVALID");const y=dataRightsBase();y.identity.method="unknown";assert.equal(dataRightsPreflight(y).code,"IDENTITY_VERIFICATION_METADATA_INVALID");const z=dataRightsBase();z.identity.verifierId=z.identity.subjectId;assert.equal(dataRightsPreflight(z).code,"IDENTITY_VERIFICATION_METADATA_INVALID");const w=dataRightsBase();w.identity.expiresAtMs=w.nowMs;assert.equal(dataRightsPreflight(w).code,"IDENTITY_VERIFICATION_METADATA_INVALID");});
test("representative requires separate actor and authority fingerprint",()=>{const x=dataRightsBase();x.identity.representativeAuthorized=true;assert.equal(dataRightsPreflight(x).code,"REPRESENTATIVE_AUTHORITY_METADATA_INVALID");const y=dataRightsBase();y.identity.representativeAuthorized=true;y.identity.actorId="representative-1";y.scope.actorId="representative-1";y.identity.representativeFingerprint="f".repeat(64);assert.equal(dataRightsPreflight(y).preflightValid,true);});
test("policy binding, jurisdiction, right allowlist, expiry and review requirement are enforced",()=>{const x=dataRightsBase();x.policy.active=false;assert.equal(dataRightsPreflight(x).code,"POLICY_METADATA_INVALID");const y=dataRightsBase();y.policy.jurisdiction="DZ";assert.equal(dataRightsPreflight(y).code,"POLICY_METADATA_INVALID");const z=dataRightsBase();z.policy.allowedRights=["access"];z.request.rightType="erasure";assert.equal(dataRightsPreflight(z).code,"POLICY_METADATA_INVALID");const w=dataRightsBase();w.policy.reviewRequired=false;assert.equal(dataRightsPreflight(w).code,"POLICY_METADATA_INVALID");});
test("policy response window is bounded and deadline is policy-supplied",()=>{const x=dataRightsBase();x.policy.maxResponseDays=91;assert.equal(dataRightsPreflight(x).code,"POLICY_METADATA_INVALID");const y=dataRightsBase();y.request.deadlineAtMs=y.request.receivedAtMs+31*24*60*60*1000;assert.equal(dataRightsPreflight(y).code,"POLICY_METADATA_INVALID");const z=dataRightsBase();z.request.deadlineAtMs=z.nowMs;assert.equal(dataRightsPreflight(z).code,"REQUEST_INVALID_OR_EXPIRED");});
test("inventory records are exact and bound to subject and tenant",()=>{const x=dataRightsBase();x.inventory[0].tenantId="tenant-other";assert.equal(dataRightsPreflight(x).code,"INVENTORY_SCOPE_OR_CHRONOLOGY_INVALID");const y=dataRightsBase();y.inventory[0].subjectId="subject-other";assert.equal(dataRightsPreflight(y).code,"INVENTORY_SCOPE_OR_CHRONOLOGY_INVALID");const z=dataRightsBase();z.inventory[0].rawData="private";assert.equal(dataRightsPreflight(z).code,"INVENTORY_SCHEMA_INVALID");});
test("export inclusion rejects third-party, special, held, non-exportable or unapproved data",()=>{for(const [field,value] of [["thirdPartyPresent",true],["specialCategory",true],["legalHoldStatus","active"],["exportable",false],["classification","security"]]){const x=dataRightsBase();x.inventory[0][field]=value;assert.equal(dataRightsPreflight(x).code,"EXPORT_RECORD_INELIGIBLE");}const y=dataRightsBase();y.inventory[0].dataClass="unlisted";assert.equal(dataRightsPreflight(y).code,"DATA_CLASS_NOT_ALLOWLISTED");});
test("erasure eligibility blocks retention, legal holds, third-party and special categories",()=>{const x=dataRightsBase();x.request.rightType="erasure";x.inventory[0].action="eligible";x.inventory[0].legalHoldStatus="active";assert.equal(dataRightsPreflight(x).code,"ERASURE_RECORD_INELIGIBLE");const y=dataRightsBase();y.request.rightType="erasure";y.inventory[0].action="eligible";y.inventory[0].retentionRequired=true;assert.equal(dataRightsPreflight(y).code,"ERASURE_RECORD_INELIGIBLE");const z=dataRightsBase();z.request.rightType="erasure";z.inventory[0].action="eligible";z.inventory[0].classification="profile";assert.equal(dataRightsPreflight(z).preflightValid,true);});
test("right-specific actions and allowlists are enforced",()=>{const x=dataRightsBase();x.request.rightType="rectification";x.inventory[0].action="include";assert.equal(dataRightsPreflight(x).code,"INVENTORY_METADATA_INVALID");const y=dataRightsBase();y.request.rightType="objection";y.inventory[0].action="review";assert.equal(dataRightsPreflight(y).preflightValid,true);});
test("duplicate fingerprints, oversized inventory, malformed arrays and hostile proxies fail closed",()=>{const x=dataRightsBase();x.inventory[1].recordFingerprint=x.inventory[0].recordFingerprint;assert.equal(dataRightsPreflight(x).code,"DUPLICATE_INVENTORY_FINGERPRINT");const y=dataRightsBase();y.inventory=Array(51).fill(y.inventory[0]);assert.equal(dataRightsPreflight(y).code,"SHAPE_INVALID");const z=dataRightsBase();z.policy.allowedRights=Array(2);assert.equal(dataRightsPreflight(z).code,"SHAPE_INVALID");const w=new Proxy(dataRightsBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(dataRightsPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("empty inventory is valid but still requires human review",()=>{const x=dataRightsBase();x.inventory=[];const r=dataRightsPreflight(x);assert.equal(r.preflightValid,true);assert.equal(r.inventoryCount,0);assert.equal(r.reviewRequired,true);});
test("privacy-minimized result never returns identifiers or record fingerprints",()=>{const r=dataRightsPreflight(dataRightsBase());assert.equal(JSON.stringify(r).includes("subject-1"),false);assert.equal(JSON.stringify(r).includes("d".repeat(64)),false);assert.equal(JSON.stringify(r).includes("e".repeat(64)),false);});

test("policy response-window arithmetic fails closed on unsafe integer overflow",()=>{const x=dataRightsBase();x.nowMs=Number.MAX_SAFE_INTEGER-2000000000;x.request.receivedAtMs=x.nowMs-24*60*60*1000;x.request.deadlineAtMs=x.nowMs+20*24*60*60*1000;x.identity.verifiedAtMs=x.nowMs-5*60*1000;x.identity.expiresAtMs=x.nowMs+20*60*1000;x.policy.expiresAtMs=x.nowMs+60*60*1000;x.inventory.forEach(r=>r.updatedAtMs=x.nowMs-1000);assert.equal(dataRightsPreflight(x).code,"POLICY_METADATA_INVALID");});

import { creatorDataRightsReviewAssignmentPreflight as rightsReviewAssignmentPreflight } from "../src/belybuz/orbit/creator-data-rights-review-assignment-preflight.js";
const rightsReviewAssignmentBase=()=>{const x=dataRightsBase();const n=x.nowMs;x.request.actorId=x.identity.actorId;x.request.verifierId=x.identity.verifierId;x.request.status="review_pending";x.request.inventorySummaryFingerprint="6".repeat(64);x.request.inventoryCount=x.inventory.length;x.request.reviewRequired=true;x.request.policyVersion=x.policy.version;x.identity.expiresAtMs=n+20*60*1000;x.assignment={assignmentId:"assignment-1",requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,actorId:x.request.actorId,reviewerId:"rights-reviewer-1",reviewerRole:"data_rights_reviewer",status:"assigned",assignmentFingerprint:"7".repeat(64),requestFingerprint:x.request.requestFingerprint,policyFingerprint:x.request.policyFingerprint,identityProofFingerprint:x.request.identityProofFingerprint,inventorySummaryFingerprint:x.request.inventorySummaryFingerprint,inventoryCount:x.request.inventoryCount,rightType:x.request.rightType,deadlineAtMs:x.request.deadlineAtMs,assignedAtMs:n-60*1000,expiresAtMs:n+15*60*1000,conflictFingerprint:"8".repeat(64),conflictFree:true};x.reviewer={reviewerId:"rights-reviewer-1",userId:"rights-reviewer-1",tenantId:x.request.tenantId,role:"data_rights_reviewer",status:"active",authorizationFingerprint:"9".repeat(64),authorizationObservedAtMs:n-5*60*1000,authorizationExpiresAtMs:n+6*60*60*1000,conflictFingerprint:"8".repeat(64),conflictFree:true};x.scope={assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,actorId:x.request.actorId,purpose:"creator_data_rights_review_assignment_preflight"};return {request:x.request,identity:x.identity,policy:x.policy,assignment:x.assignment,reviewer:x.reviewer,scope:x.scope,nowMs:n};};
test("data rights review assignment preflight validates metadata but never starts or completes review",()=>{const r=rightsReviewAssignmentPreflight(rightsReviewAssignmentBase());assert.equal(r.outcome,"creator_data_rights_review_assignment_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.reviewerAssigned,true);assert.equal(r.assignmentAuthorityVerified,false);assert.equal(r.conflictsVerified,false);assert.equal(r.reviewStarted,false);assert.equal(r.reviewCompleted,false);assert.equal(r.rightsDecisionMade,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.dataDeleted,false);assert.equal(r.auditWritten,false);assert.equal(r.notificationSent,false);assert.equal(r.executionAllowed,false);});
test("assignment binds exact request, subject, tenant, actor, policy, identity and inventory fingerprints",()=>{for(const [k,v] of [["requestId","other"],["subjectId","other"],["tenantId","tenant-other"],["actorId","other"],["requestFingerprint","a".repeat(63)+"b"],["policyFingerprint","a".repeat(64)],["identityProofFingerprint","a".repeat(64)],["inventorySummaryFingerprint","a".repeat(64)],["rightType","erasure"]]){const x=rightsReviewAssignmentBase();x.assignment[k]=v;assert.equal(rightsReviewAssignmentPreflight(x).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID",k);}});
test("reviewer active authorization, role, conflict snapshot and separation are required",()=>{const x=rightsReviewAssignmentBase();x.reviewer.status="revoked";assert.equal(rightsReviewAssignmentPreflight(x).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");const y=rightsReviewAssignmentBase();y.reviewer.role="admin";assert.equal(rightsReviewAssignmentPreflight(y).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");const z=rightsReviewAssignmentBase();z.reviewer.reviewerId=z.request.subjectId;z.assignment.reviewerId=z.reviewer.reviewerId;z.reviewer.userId=z.reviewer.reviewerId;assert.equal(rightsReviewAssignmentPreflight(z).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");});
test("reviewer authorization snapshot is fresh and bounded",()=>{const x=rightsReviewAssignmentBase();x.reviewer.authorizationObservedAtMs=x.nowMs-15*60*1000-1;assert.equal(rightsReviewAssignmentPreflight(x).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");const y=rightsReviewAssignmentBase();y.reviewer.authorizationExpiresAtMs=y.reviewer.authorizationObservedAtMs+8*60*60*1000+1;assert.equal(rightsReviewAssignmentPreflight(y).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");const z=rightsReviewAssignmentBase();z.reviewer.authorizationExpiresAtMs=z.nowMs;assert.equal(rightsReviewAssignmentPreflight(z).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");});
test("assignment conflict fingerprint must match reviewer snapshot and both be clear",()=>{const x=rightsReviewAssignmentBase();x.assignment.conflictFingerprint="a".repeat(64);assert.equal(rightsReviewAssignmentPreflight(x).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");const y=rightsReviewAssignmentBase();y.assignment.conflictFree=false;assert.equal(rightsReviewAssignmentPreflight(y).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");const z=rightsReviewAssignmentBase();z.reviewer.conflictFree=false;assert.equal(rightsReviewAssignmentPreflight(z).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");});
test("assignment chronology and expiry remain within identity, policy, reviewer and request windows",()=>{const x=rightsReviewAssignmentBase();x.assignment.assignedAtMs=x.identity.verifiedAtMs-1;assert.equal(rightsReviewAssignmentPreflight(x).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");const y=rightsReviewAssignmentBase();y.assignment.expiresAtMs=y.assignment.assignedAtMs+24*60*60*1000+1;assert.equal(rightsReviewAssignmentPreflight(y).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");const z=rightsReviewAssignmentBase();z.assignment.expiresAtMs=z.reviewer.authorizationExpiresAtMs+1;assert.equal(rightsReviewAssignmentPreflight(z).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");});
test("request and policy response deadline must be valid and bounded",()=>{const x=rightsReviewAssignmentBase();x.policy.maxResponseDays=1;assert.equal(rightsReviewAssignmentPreflight(x).code,"POLICY_SNAPSHOT_INVALID");const y=rightsReviewAssignmentBase();y.policy.maxResponseDays=91;assert.equal(rightsReviewAssignmentPreflight(y).code,"POLICY_SNAPSHOT_INVALID");const z=rightsReviewAssignmentBase();z.request.deadlineAtMs=Number.MAX_SAFE_INTEGER;assert.equal(rightsReviewAssignmentPreflight(z).code,"POLICY_SNAPSHOT_INVALID");});
test("identity proof and representative metadata remain bound",()=>{const x=rightsReviewAssignmentBase();x.identity.verificationStatus="unverified";assert.equal(rightsReviewAssignmentPreflight(x).code,"IDENTITY_SNAPSHOT_INVALID");const y=rightsReviewAssignmentBase();y.identity.representativeAuthorized=true;y.identity.representativeFingerprint="bad";assert.equal(rightsReviewAssignmentPreflight(y).code,"IDENTITY_SNAPSHOT_INVALID");const z=rightsReviewAssignmentBase();z.identity.representativeAuthorized=false;z.identity.representativeFingerprint="a".repeat(64);assert.equal(rightsReviewAssignmentPreflight(z).code,"IDENTITY_SNAPSHOT_INVALID");});
test("strict schemas, malformed hashes, counters and hostile objects reject",()=>{const x=rightsReviewAssignmentBase();x.assignment.rawData="private";assert.equal(rightsReviewAssignmentPreflight(x).code,"SHAPE_INVALID");const y=rightsReviewAssignmentBase();y.assignment.inventoryCount=-1;assert.equal(rightsReviewAssignmentPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=rightsReviewAssignmentBase();z.assignment.assignmentFingerprint="bad";assert.equal(rightsReviewAssignmentPreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const w=new Proxy(rightsReviewAssignmentBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(rightsReviewAssignmentPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorDataRightsReviewStartPreflight as rightsReviewStartPreflight } from "../src/belybuz/orbit/creator-data-rights-review-start-preflight.js";
const rightsReviewStartBase=()=>{const x=rightsReviewAssignmentBase();const n=x.nowMs;x.start={startId:"review-start-1",assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,actorId:x.request.actorId,reviewerId:x.reviewer.reviewerId,requestFingerprint:x.request.requestFingerprint,assignmentFingerprint:x.assignment.assignmentFingerprint,identityProofFingerprint:x.request.identityProofFingerprint,policyFingerprint:x.request.policyFingerprint,inventorySummaryFingerprint:x.request.inventorySummaryFingerprint,rightType:x.request.rightType,policyVersion:x.request.policyVersion,status:"prepared",startFingerprint:"a".repeat(64),nonceFingerprint:"b".repeat(64),idempotencyFingerprint:"c".repeat(64),attemptNumber:1,attemptCount:0,requestedAtMs:n-30*1000,expiresAtMs:n+2*60*1000};x.scope={startId:x.start.startId,assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,purpose:"creator_data_rights_review_start_preflight"};return {...x,start:x.start,scope:x.scope};};
test("review start preflight validates a bounded request but never starts review",()=>{const r=rightsReviewStartPreflight(rightsReviewStartBase());assert.equal(r.outcome,"creator_data_rights_review_start_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.attemptNumber,1);assert.equal(r.reviewerVerified,false);assert.equal(r.assignmentRechecked,false);assert.equal(r.reviewStartAuthorized,false);assert.equal(r.reviewStarted,false);assert.equal(r.reviewCompleted,false);assert.equal(r.rightsDecisionMade,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.dataDeleted,false);assert.equal(r.auditWritten,false);assert.equal(r.notificationSent,false);assert.equal(r.executionAllowed,false);});
test("start envelope binds request, assignment, subject, tenant, reviewer and fingerprints",()=>{for(const [k,v] of [["assignmentId","other"],["requestId","other"],["subjectId","other"],["tenantId","tenant-other"],["actorId","other"],["reviewerId","other"],["requestFingerprint","d".repeat(64)],["assignmentFingerprint","d".repeat(64)],["identityProofFingerprint","d".repeat(64)],["policyFingerprint","d".repeat(64)],["inventorySummaryFingerprint","d".repeat(64)],["rightType","erasure"]]){const x=rightsReviewStartBase();x.start[k]=v;assert.equal(rightsReviewStartPreflight(x).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID",k);}});
test("request, assignment and reviewer must remain current",()=>{const x=rightsReviewStartBase();x.request.status="completed";assert.equal(rightsReviewStartPreflight(x).code,"REQUEST_NOT_REVIEWABLE_OR_EXPIRED");const y=rightsReviewStartBase();y.assignment.status="revoked";assert.equal(rightsReviewStartPreflight(y).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");const z=rightsReviewStartBase();z.reviewer.status="revoked";assert.equal(rightsReviewStartPreflight(z).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");});
test("start chronology and expiry remain bounded by all snapshots",()=>{const x=rightsReviewStartBase();x.start.requestedAtMs=x.assignment.assignedAtMs-1;assert.equal(rightsReviewStartPreflight(x).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");const y=rightsReviewStartBase();y.start.expiresAtMs=y.start.requestedAtMs+5*60*1000+1;assert.equal(rightsReviewStartPreflight(y).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");const z=rightsReviewStartBase();z.start.expiresAtMs=z.assignment.expiresAtMs+1;assert.equal(rightsReviewStartPreflight(z).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");});
test("start attempts are sequential and capped at three",()=>{const x=rightsReviewStartBase();x.start.attemptCount=2;x.start.attemptNumber=3;assert.equal(rightsReviewStartPreflight(x).preflightValid,true);const y=rightsReviewStartBase();y.start.attemptCount=3;y.start.attemptNumber=4;assert.equal(rightsReviewStartPreflight(y).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");const z=rightsReviewStartBase();z.start.attemptNumber=2;assert.equal(rightsReviewStartPreflight(z).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");});
test("identity, policy, reviewer authorization and conflict snapshots recheck fail closed",()=>{const x=rightsReviewStartBase();x.identity.verificationStatus="revoked";assert.equal(rightsReviewStartPreflight(x).code,"IDENTITY_SNAPSHOT_INVALID");const y=rightsReviewStartBase();y.policy.active=false;assert.equal(rightsReviewStartPreflight(y).code,"POLICY_SNAPSHOT_INVALID");const z=rightsReviewStartBase();z.reviewer.authorizationObservedAtMs=z.nowMs-15*60*1000-1;assert.equal(rightsReviewStartPreflight(z).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");});
test("strict schemas, malformed fingerprints, timestamps and hostile proxies reject",()=>{const x=rightsReviewStartBase();x.start.rawText="private";assert.equal(rightsReviewStartPreflight(x).code,"SHAPE_INVALID");const y=rightsReviewStartBase();y.start.startFingerprint="bad";assert.equal(rightsReviewStartPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=rightsReviewStartBase();z.start.attemptCount=-1;assert.equal(rightsReviewStartPreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const w=new Proxy(rightsReviewStartBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(rightsReviewStartPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorDataRightsReviewEvidenceAccessPreflight as rightsReviewEvidenceAccessPreflight } from "../src/belybuz/orbit/creator-data-rights-review-evidence-access-preflight.js";
const rightsReviewEvidenceAccessBase=()=>{const x=rightsReviewStartBase();const n=x.nowMs;x.access={accessId:"review-access-1",startId:x.start.startId,assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,requestFingerprint:x.request.requestFingerprint,assignmentFingerprint:x.assignment.assignmentFingerprint,startFingerprint:x.start.startFingerprint,identityProofFingerprint:x.request.identityProofFingerprint,policyFingerprint:x.request.policyFingerprint,inventorySummaryFingerprint:x.request.inventorySummaryFingerprint,requestedDataClasses:["account","profile"],requestedRecordCount:2,maxRecordCount:2,purpose:"rights_review_scoped_evidence_access",status:"prepared",accessFingerprint:"d".repeat(64),nonceFingerprint:"e".repeat(64),idempotencyFingerprint:"f".repeat(64),requestedAtMs:n-20*1000,expiresAtMs:n+60*1000};x.scope={accessId:x.access.accessId,startId:x.start.startId,assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,purpose:"creator_data_rights_review_evidence_access_preflight"};return {request:x.request,identity:x.identity,policy:x.policy,assignment:x.assignment,reviewer:x.reviewer,start:x.start,access:x.access,scope:x.scope,nowMs:n};};
test("scoped evidence access preflight validates a bounded envelope but never retrieves",()=>{const r=rightsReviewEvidenceAccessPreflight(rightsReviewEvidenceAccessBase());assert.equal(r.outcome,"creator_data_rights_review_evidence_access_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.requestedClassCount,2);assert.equal(r.requestedRecordCount,2);assert.equal(r.maxRecordCount,2);assert.equal(r.accessGranted,false);assert.equal(r.evidenceRetrieved,false);assert.equal(r.evidenceDisclosed,false);assert.equal(r.reviewStarted,false);assert.equal(r.reviewCompleted,false);assert.equal(r.rightsDecisionMade,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.dataDeleted,false);assert.equal(r.auditWritten,false);assert.equal(r.notificationSent,false);assert.equal(r.executionAllowed,false);});
test("evidence access binds request, assignment, start, identity, policy and tenant",()=>{for(const [k,v] of [["startId","other"],["assignmentId","other"],["requestId","other"],["subjectId","other"],["tenantId","tenant-other"],["reviewerId","other"],["requestFingerprint","f".repeat(64)],["assignmentFingerprint","f".repeat(64)],["startFingerprint","f".repeat(64)],["identityProofFingerprint","f".repeat(64)],["policyFingerprint","f".repeat(64)],["inventorySummaryFingerprint","f".repeat(64)]]){const x=rightsReviewEvidenceAccessBase();x.access[k]=v;assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID",k);}});
test("requested data classes are allowlisted, minimized and unique",()=>{const x=rightsReviewEvidenceAccessBase();x.access.requestedDataClasses=["sensitive"];assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceAccessBase();y.access.requestedDataClasses=["third_party"];assert.equal(rightsReviewEvidenceAccessPreflight(y).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceAccessBase();z.access.requestedDataClasses=["account","account"];assert.equal(rightsReviewEvidenceAccessPreflight(z).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");});
test("record and class limits are bounded by inventory and policy",()=>{const x=rightsReviewEvidenceAccessBase();x.access.requestedRecordCount=0;assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceAccessBase();y.access.maxRecordCount=21;assert.equal(rightsReviewEvidenceAccessPreflight(y).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceAccessBase();z.access.maxRecordCount=z.request.inventoryCount+1;assert.equal(rightsReviewEvidenceAccessPreflight(z).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");});
test("access status, purpose and scope fail closed",()=>{const x=rightsReviewEvidenceAccessBase();x.access.status="granted";assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceAccessBase();y.access.purpose="export_all";assert.equal(rightsReviewEvidenceAccessPreflight(y).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceAccessBase();z.scope.purpose="wrong";assert.equal(rightsReviewEvidenceAccessPreflight(z).code,"SCOPE_MISMATCH");});
test("access chronology and expiry are short and bounded by upstream snapshots",()=>{const x=rightsReviewEvidenceAccessBase();x.access.requestedAtMs=x.start.requestedAtMs-1;assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceAccessBase();y.access.expiresAtMs=y.access.requestedAtMs+5*60*1000+1;assert.equal(rightsReviewEvidenceAccessPreflight(y).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceAccessBase();z.access.expiresAtMs=z.start.expiresAtMs+1;assert.equal(rightsReviewEvidenceAccessPreflight(z).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");});
test("current request, identity, policy, assignment, reviewer and start snapshots are required",()=>{const x=rightsReviewEvidenceAccessBase();x.request.status="closed";assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"REQUEST_NOT_REVIEWABLE_OR_EXPIRED");const y=rightsReviewEvidenceAccessBase();y.identity.expiresAtMs=y.nowMs;assert.equal(rightsReviewEvidenceAccessPreflight(y).code,"IDENTITY_SNAPSHOT_INVALID");const z=rightsReviewEvidenceAccessBase();z.start.status="started";assert.equal(rightsReviewEvidenceAccessPreflight(z).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");});
test("strict schemas, malformed fingerprints, counters and hostile objects reject",()=>{const x=rightsReviewEvidenceAccessBase();x.access.rawEvidence="private";assert.equal(rightsReviewEvidenceAccessPreflight(x).code,"SHAPE_INVALID");const y=rightsReviewEvidenceAccessBase();y.access.accessFingerprint="bad";assert.equal(rightsReviewEvidenceAccessPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=rightsReviewEvidenceAccessBase();z.access.requestedRecordCount=-1;assert.equal(rightsReviewEvidenceAccessPreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const w=new Proxy(rightsReviewEvidenceAccessBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(rightsReviewEvidenceAccessPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorDataRightsReviewEvidenceManifestPreflight as rightsReviewEvidenceManifestPreflight } from "../src/belybuz/orbit/creator-data-rights-review-evidence-manifest-preflight.js";
const rightsReviewEvidenceManifestBase=()=>{const x=rightsReviewEvidenceAccessBase();const n=x.nowMs;x.manifest={manifestId:"review-manifest-1",accessId:x.access.accessId,startId:x.start.startId,assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,requestFingerprint:x.request.requestFingerprint,accessFingerprint:x.access.accessFingerprint,inventorySummaryFingerprint:x.request.inventorySummaryFingerprint,recordFingerprints:["1".repeat(64),"2".repeat(64)],recordClasses:["account","profile"],recordCount:2,dataClassCount:2,purpose:"rights_review_evidence_manifest_preview",status:"prepared",manifestFingerprint:"3".repeat(64),createdAtMs:n-10*1000,expiresAtMs:n+30*1000};x.scope={manifestId:x.manifest.manifestId,accessId:x.access.accessId,startId:x.start.startId,assignmentId:x.assignment.assignmentId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,purpose:"creator_data_rights_review_evidence_manifest_preflight"};return {request:x.request,identity:x.identity,policy:x.policy,assignment:x.assignment,reviewer:x.reviewer,start:x.start,access:x.access,manifest:x.manifest,scope:x.scope,nowMs:n};};
test("evidence manifest preflight validates a fingerprint-only preview but never retrieves",()=>{const r=rightsReviewEvidenceManifestPreflight(rightsReviewEvidenceManifestBase());assert.equal(r.outcome,"creator_data_rights_review_evidence_manifest_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.recordCount,2);assert.equal(r.dataClassCount,2);assert.equal(r.manifestFingerprintValidated,false);assert.equal(r.recordsRetrieved,false);assert.equal(r.recordsDisclosed,false);assert.equal(r.accessGranted,false);assert.equal(r.reviewStarted,false);assert.equal(r.reviewCompleted,false);assert.equal(r.rightsDecisionMade,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.dataDeleted,false);assert.equal(r.auditWritten,false);assert.equal(r.notificationSent,false);assert.equal(r.executionAllowed,false);});
test("manifest binds request, access, assignment, start, subject, tenant and fingerprints",()=>{for(const [k,v] of [["accessId","other"],["startId","other"],["assignmentId","other"],["requestId","other"],["subjectId","other"],["tenantId","tenant-other"],["reviewerId","other"],["requestFingerprint","f".repeat(64)],["accessFingerprint","f".repeat(64)],["inventorySummaryFingerprint","f".repeat(64)]]){const x=rightsReviewEvidenceManifestBase();x.manifest[k]=v;assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"MANIFEST_BINDING_OR_WINDOW_INVALID",k);}});
test("manifest records must match access class and count envelope",()=>{const x=rightsReviewEvidenceManifestBase();x.manifest.recordCount=1;assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceManifestBase();y.manifest.recordCount=3;y.manifest.recordFingerprints.push("4".repeat(64));y.manifest.recordClasses.push("account");assert.equal(rightsReviewEvidenceManifestPreflight(y).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceManifestBase();z.manifest.recordClasses=["sensitive","profile"];assert.equal(rightsReviewEvidenceManifestPreflight(z).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");});
test("manifest rejects duplicates, raw identifiers and classes outside access scope",()=>{const x=rightsReviewEvidenceManifestBase();x.manifest.recordFingerprints[1]=x.manifest.recordFingerprints[0];assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceManifestBase();y.manifest.recordClasses=["account","content"];assert.equal(rightsReviewEvidenceManifestPreflight(y).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceManifestBase();z.manifest.recordId="raw-db-id";assert.equal(rightsReviewEvidenceManifestPreflight(z).code,"SHAPE_INVALID");});
test("manifest data-class count must match unique classes and record classes",()=>{const x=rightsReviewEvidenceManifestBase();x.manifest.dataClassCount=1;assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceManifestBase();y.manifest.recordClasses=["account","account"];y.manifest.dataClassCount=1;assert.equal(rightsReviewEvidenceManifestPreflight(y).preflightValid,true);});
test("manifest chronology and expiry remain bounded by access and upstream windows",()=>{const x=rightsReviewEvidenceManifestBase();x.manifest.createdAtMs=x.access.requestedAtMs-1;assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceManifestBase();y.manifest.expiresAtMs=y.access.expiresAtMs+1;assert.equal(rightsReviewEvidenceManifestPreflight(y).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceManifestBase();z.manifest.expiresAtMs=z.manifest.createdAtMs+5*60*1000+1;assert.equal(rightsReviewEvidenceManifestPreflight(z).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");});
test("upstream request, identity, assignment, reviewer, start and access snapshots recheck",()=>{const x=rightsReviewEvidenceManifestBase();x.access.status="revoked";assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const y=rightsReviewEvidenceManifestBase();y.assignment.status="revoked";assert.equal(rightsReviewEvidenceManifestPreflight(y).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");const z=rightsReviewEvidenceManifestBase();z.start.status="started";assert.equal(rightsReviewEvidenceManifestPreflight(z).code,"REVIEW_START_BINDING_OR_WINDOW_INVALID");});
test("strict schemas, malformed fingerprints, arrays and hostile objects reject",()=>{const x=rightsReviewEvidenceManifestBase();x.manifest.content="private";assert.equal(rightsReviewEvidenceManifestPreflight(x).code,"SHAPE_INVALID");const y=rightsReviewEvidenceManifestBase();y.manifest.manifestFingerprint="bad";assert.equal(rightsReviewEvidenceManifestPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=rightsReviewEvidenceManifestBase();z.manifest.recordFingerprints=[];assert.equal(rightsReviewEvidenceManifestPreflight(z).code,"SHAPE_INVALID");const w=new Proxy(rightsReviewEvidenceManifestBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(rightsReviewEvidenceManifestPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorDataRightsReviewRecommendationPreflight as rightsReviewRecommendationPreflight } from "../src/belybuz/orbit/creator-data-rights-review-recommendation-preflight.js";
const rightsReviewRecommendationBase=()=>{const x=rightsReviewEvidenceManifestBase();const n=x.nowMs;x.review={reviewId:"rights-review-1",assignmentId:x.assignment.assignmentId,startId:x.start.startId,accessId:x.access.accessId,manifestId:x.manifest.manifestId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,requestFingerprint:x.request.requestFingerprint,assignmentFingerprint:x.assignment.assignmentFingerprint,startFingerprint:x.start.startFingerprint,accessFingerprint:x.access.accessFingerprint,manifestFingerprint:x.manifest.manifestFingerprint,evidenceFingerprints:[x.manifest.recordFingerprints[0]],recommendation:"recommend_fulfil",reasonCode:"records_found",rationaleFingerprint:"4".repeat(64),status:"completed",reviewFingerprint:"5".repeat(64),policyVersion:x.request.policyVersion,startedAtMs:n-5*1000,completedAtMs:n-2*1000,expiresAtMs:n+10*60*1000};x.proposal={proposalId:"recommendation-1",reviewId:x.review.reviewId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,rightType:x.request.rightType,recommendation:x.review.recommendation,reasonCode:x.review.reasonCode,rationaleFingerprint:x.review.rationaleFingerprint,evidenceFingerprint:x.review.reviewFingerprint,requestFingerprint:x.request.requestFingerprint,assignmentFingerprint:x.assignment.assignmentFingerprint,reviewFingerprint:x.review.reviewFingerprint,policyFingerprint:x.policy.fingerprint,status:"pending_decision",proposedAtMs:n-1*1000,expiresAtMs:n+5*60*1000,policyVersion:x.request.policyVersion};x.scope={proposalId:x.proposal.proposalId,reviewId:x.review.reviewId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,purpose:"creator_data_rights_review_recommendation_preflight"};return {request:x.request,identity:x.identity,policy:x.policy,assignment:x.assignment,reviewer:x.reviewer,start:x.start,access:x.access,manifest:x.manifest,review:x.review,proposal:x.proposal,scope:x.scope,nowMs:n};};
test("rights review recommendation preflight validates a proposal but never decides or fulfils",()=>{const r=rightsReviewRecommendationPreflight(rightsReviewRecommendationBase());assert.equal(r.outcome,"creator_data_rights_review_recommendation_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.recommendation,"recommend_fulfil");assert.equal(r.reasonCode,"records_found");assert.equal(r.recommendationPrepared,true);assert.equal(r.reviewerVerified,false);assert.equal(r.decisionMade,false);assert.equal(r.decisionFinalized,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.dataDeleted,false);assert.equal(r.auditWritten,false);assert.equal(r.notificationSent,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("recommendation binds request, assignment, review, tenant and policy fingerprints",()=>{for(const [k,v] of [["reviewId","other"],["requestId","other"],["subjectId","other"],["tenantId","tenant-other"],["reviewerId","other"],["requestFingerprint","f".repeat(64)],["assignmentFingerprint","f".repeat(64)],["reviewFingerprint","f".repeat(64)],["policyFingerprint","f".repeat(64)],["evidenceFingerprint","f".repeat(64)]]){const x=rightsReviewRecommendationBase();x.proposal[k]=v;assert.equal(rightsReviewRecommendationPreflight(x).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID",k);}});
test("recommendation and reason codes are allowlisted",()=>{const x=rightsReviewRecommendationBase();x.proposal.recommendation="execute";assert.equal(rightsReviewRecommendationPreflight(x).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID");const y=rightsReviewRecommendationBase();y.review.reasonCode="free_text";assert.equal(rightsReviewRecommendationPreflight(y).code,"REVIEW_BINDING_OR_WINDOW_INVALID");const z=rightsReviewRecommendationBase();z.proposal.reasonCode="other";assert.equal(rightsReviewRecommendationPreflight(z).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID");});
test("review must bind to evidence manifest and only reference unique manifest fingerprints",()=>{const x=rightsReviewRecommendationBase();x.review.evidenceFingerprints=["f".repeat(64)];assert.equal(rightsReviewRecommendationPreflight(x).code,"REVIEW_BINDING_OR_WINDOW_INVALID");const y=rightsReviewRecommendationBase();y.review.evidenceFingerprints.push(y.review.evidenceFingerprints[0]);assert.equal(rightsReviewRecommendationPreflight(y).code,"REVIEW_BINDING_OR_WINDOW_INVALID");const z=rightsReviewRecommendationBase();z.review.manifestFingerprint="f".repeat(64);assert.equal(rightsReviewRecommendationPreflight(z).code,"REVIEW_BINDING_OR_WINDOW_INVALID");});
test("review status, chronology and expiry are bounded",()=>{const x=rightsReviewRecommendationBase();x.review.status="in_progress";assert.equal(rightsReviewRecommendationPreflight(x).code,"REVIEW_BINDING_OR_WINDOW_INVALID");const y=rightsReviewRecommendationBase();y.review.startedAtMs=y.manifest.createdAtMs-1;assert.equal(rightsReviewRecommendationPreflight(y).code,"REVIEW_BINDING_OR_WINDOW_INVALID");const z=rightsReviewRecommendationBase();z.review.completedAtMs=z.nowMs+1;assert.equal(rightsReviewRecommendationPreflight(z).code,"REVIEW_BINDING_OR_WINDOW_INVALID");});
test("proposal must follow completed review and use a bounded decision window",()=>{const x=rightsReviewRecommendationBase();x.proposal.proposedAtMs=x.review.completedAtMs-1;assert.equal(rightsReviewRecommendationPreflight(x).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID");const y=rightsReviewRecommendationBase();y.proposal.expiresAtMs=y.proposal.proposedAtMs+15*60*1000+1;assert.equal(rightsReviewRecommendationPreflight(y).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID");const z=rightsReviewRecommendationBase();z.proposal.status="finalized";assert.equal(rightsReviewRecommendationPreflight(z).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID");});
test("upstream request, identity, assignment, reviewer, start, access and manifest snapshots fail closed",()=>{const x=rightsReviewRecommendationBase();x.access.status="revoked";assert.equal(rightsReviewRecommendationPreflight(x).code,"ACCESS_ENVELOPE_BINDING_OR_WINDOW_INVALID");const y=rightsReviewRecommendationBase();y.manifest.status="invalid";assert.equal(rightsReviewRecommendationPreflight(y).code,"MANIFEST_BINDING_OR_WINDOW_INVALID");const z=rightsReviewRecommendationBase();z.reviewer.status="revoked";assert.equal(rightsReviewRecommendationPreflight(z).code,"REVIEWER_AUTHORIZATION_OR_SEPARATION_INVALID");});
test("strict schemas, malformed fingerprints and hostile objects reject",()=>{const x=rightsReviewRecommendationBase();x.review.notes="raw personal data";assert.equal(rightsReviewRecommendationPreflight(x).code,"SHAPE_INVALID");const y=rightsReviewRecommendationBase();y.proposal.rationaleFingerprint="bad";assert.equal(rightsReviewRecommendationPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=new Proxy(rightsReviewRecommendationBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(rightsReviewRecommendationPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorDataRightsDecisionPreflight as rightsDecisionPreflight } from "../src/belybuz/orbit/creator-data-rights-decision-preflight.js";
const rightsDecisionBase=()=>{const x=rightsReviewRecommendationBase();const n=x.nowMs;x.decision={decisionId:"rights-decision-1",proposalId:x.proposal.proposalId,reviewId:x.review.reviewId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,decisionMakerId:"decision-maker-1",decisionMakerRole:"privacy_officer",rightType:x.request.rightType,outcome:"grant",reasonCode:x.proposal.reasonCode,recommendationAccepted:true,recommendationFingerprint:x.proposal.reviewFingerprint,rationaleFingerprint:x.review.rationaleFingerprint,evidenceFingerprint:x.proposal.evidenceFingerprint,requestFingerprint:x.request.requestFingerprint,assignmentFingerprint:x.assignment.assignmentFingerprint,reviewFingerprint:x.review.reviewFingerprint,proposalFingerprint:x.proposal.reviewFingerprint,policyFingerprint:x.policy.fingerprint,decisionFingerprint:"6".repeat(64),status:"prepared",proposedAtMs:n-500,expiresAtMs:n+4*60*1000,policyVersion:x.request.policyVersion};x.approvals=[{approvalId:"approval-1",approverId:"approver-1",userId:"approver-1",tenantId:x.request.tenantId,role:"legal_reviewer",status:"active",decision:"approve",decisionFingerprint:x.decision.decisionFingerprint,authorizationFingerprint:"7".repeat(64),conflictFingerprint:"8".repeat(64),observedAtMs:n-5*60*1000,approvedAtMs:n-400,expiresAtMs:n+4*60*1000,conflictFree:true}];x.scope={decisionId:x.decision.decisionId,proposalId:x.proposal.proposalId,reviewId:x.review.reviewId,requestId:x.request.requestId,subjectId:x.request.subjectId,tenantId:x.request.tenantId,reviewerId:x.reviewer.reviewerId,purpose:"creator_data_rights_decision_preflight"};return {request:x.request,identity:x.identity,policy:x.policy,assignment:x.assignment,reviewer:x.reviewer,start:x.start,access:x.access,manifest:x.manifest,review:x.review,proposal:x.proposal,decision:x.decision,approvals:x.approvals,scope:x.scope,nowMs:n};};
test("rights decision preflight validates a prepared proposal but never finalizes or fulfils",()=>{const r=rightsDecisionPreflight(rightsDecisionBase());assert.equal(r.outcome,"creator_data_rights_decision_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.outcomeProposed,"grant");assert.equal(r.approvalsRequired,1);assert.equal(r.approvalsVerified,false);assert.equal(r.decisionAuthorized,false);assert.equal(r.decisionFinalized,false);assert.equal(r.rightsFulfilled,false);assert.equal(r.dataExported,false);assert.equal(r.dataChanged,false);assert.equal(r.dataDeleted,false);assert.equal(r.auditWritten,false);assert.equal(r.notificationSent,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("decision binds proposal, review, request, subject, tenant, reviewer and fingerprints",()=>{for(const [k,v] of [["decisionId","other"],["proposalId","other"],["reviewId","other"],["requestId","other"],["subjectId","other"],["tenantId","tenant-other"],["reviewerId","other"],["requestFingerprint","f".repeat(64)],["assignmentFingerprint","f".repeat(64)],["reviewFingerprint","f".repeat(64)],["proposalFingerprint","f".repeat(64)],["policyFingerprint","f".repeat(64)],["evidenceFingerprint","f".repeat(64)]]){const x=rightsDecisionBase();x.decision[k]=v;assert.equal(rightsDecisionPreflight(x).code,"DECISION_BINDING_OR_WINDOW_INVALID",k);}});
test("decision outcome, reason and recommendation mapping are strict",()=>{const x=rightsDecisionBase();x.decision.outcome="execute";assert.equal(rightsDecisionPreflight(x).code,"DECISION_BINDING_OR_WINDOW_INVALID");const y=rightsDecisionBase();y.decision.recommendationAccepted=false;assert.equal(rightsDecisionPreflight(y).code,"DECISION_BINDING_OR_WINDOW_INVALID");const z=rightsDecisionBase();z.decision.recommendationAccepted=false;z.decision.reasonCode="recommendation_disagreement";z.decision.outcome="deny";assert.equal(rightsDecisionPreflight(z).preflightValid,true);});
test("decision and approval windows follow proposal and remain bounded",()=>{const x=rightsDecisionBase();x.decision.proposedAtMs=x.proposal.proposedAtMs-1;assert.equal(rightsDecisionPreflight(x).code,"DECISION_BINDING_OR_WINDOW_INVALID");const y=rightsDecisionBase();y.decision.expiresAtMs=y.decision.proposedAtMs+15*60*1000+1;assert.equal(rightsDecisionPreflight(y).code,"DECISION_BINDING_OR_WINDOW_INVALID");const z=rightsDecisionBase();z.approvals[0].approvedAtMs=z.decision.proposedAtMs-1;assert.equal(rightsDecisionPreflight(z).code,"APPROVAL_QUORUM_BINDING_INVALID");});
test("approver identity, role, tenant, separation, consent and conflict snapshot are required",()=>{const x=rightsDecisionBase();x.approvals[0].status="revoked";assert.equal(rightsDecisionPreflight(x).code,"APPROVAL_QUORUM_BINDING_INVALID");const y=rightsDecisionBase();y.approvals[0].tenantId="tenant-other";assert.equal(rightsDecisionPreflight(y).code,"APPROVAL_QUORUM_BINDING_INVALID");const z=rightsDecisionBase();z.approvals[0].approverId=z.decision.decisionMakerId;z.approvals[0].userId=z.decision.decisionMakerId;assert.equal(rightsDecisionPreflight(z).code,"APPROVAL_QUORUM_BINDING_INVALID");});
test("erasure decision requires two independent approvers with distinct roles",()=>{const x=rightsDecisionBase();x.request.rightType="erasure";x.assignment.rightType="erasure";x.start.rightType="erasure";x.decision.rightType="erasure";x.proposal.rightType="erasure";if(!x.policy.allowedRights.includes("erasure"))x.policy.allowedRights.push("erasure");assert.equal(rightsDecisionPreflight(x).code,"APPROVAL_QUORUM_BINDING_INVALID");const y=rightsDecisionBase();y.request.rightType="erasure";y.assignment.rightType="erasure";y.start.rightType="erasure";y.decision.rightType="erasure";y.proposal.rightType="erasure";if(!y.policy.allowedRights.includes("erasure"))y.policy.allowedRights.push("erasure");y.approvals.push({...y.approvals[0],approvalId:"approval-2",approverId:"approver-2",userId:"approver-2",role:"privacy_officer",authorizationFingerprint:"9".repeat(64),conflictFingerprint:"a".repeat(64)});assert.equal(rightsDecisionPreflight(y).preflightValid,true);const z=rightsDecisionBase();z.request.rightType="erasure";z.assignment.rightType="erasure";z.start.rightType="erasure";z.decision.rightType="erasure";z.proposal.rightType="erasure";if(!z.policy.allowedRights.includes("erasure"))z.policy.allowedRights.push("erasure");z.approvals.push({...z.approvals[0],approvalId:"approval-2",approverId:"approver-2",userId:"approver-2",role:"legal_reviewer"});assert.equal(rightsDecisionPreflight(z).code,"APPROVAL_QUORUM_BINDING_INVALID");});
test("upstream proposal, review, assignment, reviewer and request snapshots fail closed",()=>{const x=rightsDecisionBase();x.proposal.status="finalized";assert.equal(rightsDecisionPreflight(x).code,"PROPOSAL_BINDING_OR_WINDOW_INVALID");const y=rightsDecisionBase();y.review.status="in_progress";assert.equal(rightsDecisionPreflight(y).code,"REVIEW_BINDING_OR_WINDOW_INVALID");const z=rightsDecisionBase();z.assignment.status="revoked";assert.equal(rightsDecisionPreflight(z).code,"ASSIGNMENT_BINDING_OR_WINDOW_INVALID");});
test("strict schemas, malformed fingerprints, approvals and hostile objects reject",()=>{const x=rightsDecisionBase();x.decision.freeText="personal details";assert.equal(rightsDecisionPreflight(x).code,"SHAPE_INVALID");const y=rightsDecisionBase();y.decision.decisionFingerprint="bad";assert.equal(rightsDecisionPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=rightsDecisionBase();z.approvals=[];assert.equal(rightsDecisionPreflight(z).code,"SHAPE_INVALID");const w=new Proxy(rightsDecisionBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(rightsDecisionPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});
