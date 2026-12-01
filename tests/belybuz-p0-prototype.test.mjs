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

import { creatorAppealReviewerEligibilityPreflight } from "../src/belybuz/orbit/creator-appeal-review-eligibility.js";
const appealReviewerBase=()=>({appeal:{appealId:"appeal-r1",decisionId:"decision-r1",creatorId:"creator-r1",tenantId:"tenant-r1",decisionVersion:"v2",decisionFingerprint:"a".repeat(64),appealFingerprint:"b".repeat(64),status:"submitted",submittedAtMs:2000,reviewDeadlineAtMs:50000,reviewStartedAtMs:null,reviewerAssignedId:null,evidenceFingerprints:["c".repeat(64)]},decision:{decisionId:"decision-r1",creatorId:"creator-r1",tenantId:"tenant-r1",decisionVersion:"v2",decisionFingerprint:"a".repeat(64),decisionMakerId:"decision-maker-r1",originalReviewerId:"reviewer-old",status:"finalized",decidedAtMs:1000,appealable:true},scope:{appealId:"appeal-r1",creatorId:"creator-r1",tenantId:"tenant-r1",purpose:"creator_appeal_review_eligibility_preflight"},actor:{role:"appeal_reviewer",actorId:"reviewer-new",userId:"reviewer-new",tenantId:"tenant-r1"},independence:{reviewerId:"reviewer-new",noConflictAttested:true,conflictCheckFingerprint:"d".repeat(64),attestedAtMs:2500,policyVersion:"policy-v1"},nowMs:3000});
test("appeal reviewer eligibility validates metadata only and grants no review authority",()=>{const r=creatorAppealReviewerEligibilityPreflight(appealReviewerBase());assert.equal(r.outcome,"appeal_reviewer_eligibility_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.independenceAttestationValidated,true);assert.equal(r.independenceVerified,false);assert.equal(r.reviewAuthorizationVerified,false);assert.equal(r.reviewerAssigned,false);assert.equal(r.reviewStarted,false);assert.equal(r.evidenceFetched,false);assert.equal(r.evidenceDisclosed,false);assert.equal(r.adjudicationPerformed,false);assert.equal(r.decisionChanged,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);assert.equal("evidenceFingerprints" in r,false);});
test("appeal reviewer eligibility binds decision, appeal version, creator, tenant and fingerprints",()=>{const x=appealReviewerBase();x.appeal.decisionVersion="v1";assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"DECISION_BINDING_MISMATCH");const y=appealReviewerBase();y.scope.tenantId="tenant-other";assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"SCOPE_OR_ACTOR_MISMATCH");const z=appealReviewerBase();z.decision.decisionFingerprint="e".repeat(64);assert.equal(creatorAppealReviewerEligibilityPreflight(z).code,"DECISION_BINDING_MISMATCH");});
test("appeal reviewer must be independent of creator, original decision maker and original reviewer",()=>{const x=appealReviewerBase();x.independence.reviewerId="creator-r1";x.actor.actorId=x.actor.userId="creator-r1";assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"REVIEWER_CONFLICT");const y=appealReviewerBase();y.independence.reviewerId="decision-maker-r1";y.actor.actorId=y.actor.userId="decision-maker-r1";assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"REVIEWER_CONFLICT");const z=appealReviewerBase();z.independence.reviewerId="reviewer-old";z.actor.actorId=z.actor.userId="reviewer-old";assert.equal(creatorAppealReviewerEligibilityPreflight(z).code,"REVIEWER_CONFLICT");});
test("appeal reviewer actor role, identity and tenant are server-bound",()=>{const x=appealReviewerBase();x.actor.role="creator";assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"SCOPE_OR_ACTOR_MISMATCH");const y=appealReviewerBase();y.actor.userId="different";assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"SCOPE_OR_ACTOR_MISMATCH");const z=appealReviewerBase();z.actor.tenantId="tenant-other";assert.equal(creatorAppealReviewerEligibilityPreflight(z).code,"SCOPE_OR_ACTOR_MISMATCH");});
test("appeal reviewer requires a clear conflict attestation and valid fingerprint",()=>{const x=appealReviewerBase();x.independence.noConflictAttested=false;assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"REVIEWER_CONFLICT");const y=appealReviewerBase();y.independence.conflictCheckFingerprint="bad";assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"IDENTITY_OR_TIME_INVALID");});
test("appeal reviewer attestation must be fresh, after submission and not in future",()=>{const x=appealReviewerBase();x.nowMs=x.independence.attestedAtMs+24*60*60*1000+1;assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"REVIEW_WINDOW_OR_ATTESTATION_STALE");const y=appealReviewerBase();y.independence.attestedAtMs=4000;assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"REVIEW_WINDOW_OR_ATTESTATION_STALE");const z=appealReviewerBase();z.independence.attestedAtMs=1000;assert.equal(creatorAppealReviewerEligibilityPreflight(z).code,"REVIEW_WINDOW_OR_ATTESTATION_STALE");});
test("appeal review deadline, decision status and appeal status fail closed",()=>{const x=appealReviewerBase();x.nowMs=50001;assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"REVIEW_WINDOW_OR_ATTESTATION_STALE");const y=appealReviewerBase();y.decision.status="draft";assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"DECISION_NOT_APPEALABLE");const z=appealReviewerBase();z.appeal.status="closed";assert.equal(creatorAppealReviewerEligibilityPreflight(z).code,"APPEAL_NOT_REVIEWABLE");});
test("appeal review preflight blocks already assigned or started review",()=>{const x=appealReviewerBase();x.appeal.reviewerAssignedId="reviewer-new";assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"REVIEW_ALREADY_STARTED_OR_ASSIGNED");const y=appealReviewerBase();y.appeal.reviewStartedAtMs=2500;assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"REVIEW_ALREADY_STARTED_OR_ASSIGNED");});
test("appeal review evidence fingerprints must be unique and valid without retrieval",()=>{const x=appealReviewerBase();x.appeal.evidenceFingerprints.push(x.appeal.evidenceFingerprints[0]);assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"EVIDENCE_FINGERPRINTS_INVALID");const y=appealReviewerBase();y.appeal.evidenceFingerprints=["bad"];assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"EVIDENCE_FINGERPRINTS_INVALID");});
test("appeal reviewer eligibility fails closed on unknown, accessor and proxy input",()=>{const x=appealReviewerBase();x.actor.extra=true;assert.equal(creatorAppealReviewerEligibilityPreflight(x).code,"SHAPE_INVALID");const y=appealReviewerBase();Object.defineProperty(y.appeal,"status",{enumerable:true,get(){throw Error("hostile")}});assert.equal(creatorAppealReviewerEligibilityPreflight(y).code,"SHAPE_INVALID");const z=new Proxy(appealReviewerBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(creatorAppealReviewerEligibilityPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorAppealEvidenceAccessPreflight as appealEvidenceAccessPreflight } from "../src/belybuz/orbit/creator-appeal-evidence-access-preflight.js";
const appealEvidenceAccessBase=()=>({appeal:{appealId:"appeal-e1",decisionId:"decision-e1",creatorId:"creator-e1",tenantId:"tenant-e1",decisionVersion:"v3",decisionFingerprint:"a".repeat(64),status:"review_in_progress",submittedAtMs:1800,reviewerAssignedId:"reviewer-e1",reviewStartedAtMs:2000,reviewDeadlineAtMs:60000},decision:{decisionId:"decision-e1",creatorId:"creator-e1",tenantId:"tenant-e1",decisionVersion:"v3",decisionFingerprint:"a".repeat(64),status:"finalized",decidedAtMs:1000},scope:{appealId:"appeal-e1",creatorId:"creator-e1",tenantId:"tenant-e1",purpose:"creator_appeal_evidence_access_preflight"},actor:{role:"appeal_reviewer",actorId:"reviewer-e1",userId:"reviewer-e1",tenantId:"tenant-e1"},reviewer:{reviewerId:"reviewer-e1",userId:"reviewer-e1",tenantId:"tenant-e1",role:"appeal_reviewer",authorizationStatus:"active",authorizationFingerprint:"b".repeat(64),authorizationExpiresAtMs:50000},access:{requestId:"request-e1",appealId:"appeal-e1",decisionId:"decision-e1",creatorId:"creator-e1",tenantId:"tenant-e1",decisionVersion:"v3",decisionFingerprint:"a".repeat(64),purpose:"creator_appeal_evidence_access_preflight",requestedEvidenceIds:["evidence-e1"],requestedAtMs:2500,expiresAtMs:8000,policyVersion:"policy-v1"},evidence:[{evidenceId:"evidence-e1",appealId:"appeal-e1",decisionId:"decision-e1",creatorId:"creator-e1",tenantId:"tenant-e1",evidenceType:"creator_submitted_summary",status:"verified",rightsStatus:"cleared",redactionStatus:"verified",accessLevel:"summary_only",fingerprint:"c".repeat(64),submittedAtMs:2200,expiresAtMs:7000}],nowMs:3000});
test("appeal evidence access preflight is valid but grants no access",()=>{const r=appealEvidenceAccessPreflight(appealEvidenceAccessBase());assert.equal(r.outcome,"appeal_evidence_access_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.checkedEvidenceCount,1);assert.equal(r.reviewerAuthorizationVerified,false);assert.equal(r.accessGranted,false);assert.equal(r.evidenceFetchAllowed,false);assert.equal(r.evidenceDisclosed,false);assert.equal(r.rawEvidenceReturned,false);assert.equal(r.fullContentAccessAllowed,false);assert.equal(r.adjudicationPerformed,false);assert.equal(r.decisionChanged,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("appeal evidence access binds decision version, fingerprint and tenant",()=>{const x=appealEvidenceAccessBase();x.appeal.decisionVersion="v2";assert.equal(appealEvidenceAccessPreflight(x).code,"DECISION_BINDING_MISMATCH");const y=appealEvidenceAccessBase();y.scope.tenantId="tenant-other";assert.equal(appealEvidenceAccessPreflight(y).code,"ACTOR_OR_SCOPE_MISMATCH");const z=appealEvidenceAccessBase();z.evidence[0].tenantId="tenant-other";assert.equal(appealEvidenceAccessPreflight(z).code,"EVIDENCE_SCOPE_MISMATCH");});
test("appeal evidence access requires an assigned active review",()=>{const x=appealEvidenceAccessBase();x.appeal.reviewerAssignedId="another";assert.equal(appealEvidenceAccessPreflight(x).code,"APPEAL_REVIEW_NOT_ACTIVE");const y=appealEvidenceAccessBase();y.appeal.status="submitted";assert.equal(appealEvidenceAccessPreflight(y).code,"APPEAL_REVIEW_NOT_ACTIVE");const z=appealEvidenceAccessBase();z.appeal.reviewStartedAtMs=4000;assert.equal(appealEvidenceAccessPreflight(z).code,"APPEAL_REVIEW_NOT_ACTIVE");});
test("reviewer authorization snapshot must be active and not expired",()=>{const x=appealEvidenceAccessBase();x.reviewer.authorizationStatus="revoked";assert.equal(appealEvidenceAccessPreflight(x).code,"REVIEWER_AUTHORIZATION_NOT_CURRENT");const y=appealEvidenceAccessBase();y.reviewer.authorizationExpiresAtMs=3000;assert.equal(appealEvidenceAccessPreflight(y).code,"REVIEWER_AUTHORIZATION_NOT_CURRENT");});
test("request purpose and expiry are enforced",()=>{const x=appealEvidenceAccessBase();x.access.purpose="other";assert.equal(appealEvidenceAccessPreflight(x).code,"ACCESS_REQUEST_SCOPE_OR_WINDOW_INVALID");const y=appealEvidenceAccessBase();y.access.expiresAtMs=y.access.requestedAtMs+15*60*1000+1;assert.equal(appealEvidenceAccessPreflight(y).code,"ACCESS_REQUEST_SCOPE_OR_WINDOW_INVALID");const z=appealEvidenceAccessBase();z.access.requestedAtMs=4000;assert.equal(appealEvidenceAccessPreflight(z).code,"ACCESS_REQUEST_SCOPE_OR_WINDOW_INVALID");});
test("requested evidence identifiers must be a unique exact set",()=>{const x=appealEvidenceAccessBase();x.evidence.push({...x.evidence[0]});x.access.requestedEvidenceIds.push("evidence-e1");assert.equal(appealEvidenceAccessPreflight(x).code,"EVIDENCE_REQUEST_SET_MISMATCH");const y=appealEvidenceAccessBase();y.evidence[0].evidenceId="other";assert.equal(appealEvidenceAccessPreflight(y).code,"EVIDENCE_REQUEST_SET_MISMATCH");});
test("rejects unknown, sensitive or full-content evidence types",()=>{for(const t of ["contact_details","health_data","full_document","unknown"]){const x=appealEvidenceAccessBase();x.evidence[0].evidenceType=t;assert.equal(appealEvidenceAccessPreflight(x).code,"EVIDENCE_NOT_MINIMIZED_OR_CLEARED");}});
test("requires verified status, cleared rights, redaction and summary-only level",()=>{for(const [k,v] of [["status","pending"],["rightsStatus","pending"],["redactionStatus","not_verified"],["accessLevel","full_content"]]){const x=appealEvidenceAccessBase();x.evidence[0][k]=v;assert.equal(appealEvidenceAccessPreflight(x).code,"EVIDENCE_NOT_MINIMIZED_OR_CLEARED");}});
test("rejects evidence outside request window or expired",()=>{const x=appealEvidenceAccessBase();x.evidence[0].submittedAtMs=3001;assert.equal(appealEvidenceAccessPreflight(x).code,"EVIDENCE_TIME_INVALID");const y=appealEvidenceAccessBase();y.evidence[0].expiresAtMs=3000;assert.equal(appealEvidenceAccessPreflight(y).code,"EVIDENCE_TIME_INVALID");const z=appealEvidenceAccessBase();z.evidence[0].expiresAtMs=9000;assert.equal(appealEvidenceAccessPreflight(z).code,"EVIDENCE_TIME_INVALID");});
test("duplicate evidence fingerprints fail closed",()=>{const x=appealEvidenceAccessBase();x.evidence.push({...x.evidence[0],evidenceId:"evidence-e2"});x.access.requestedEvidenceIds.push("evidence-e2");assert.equal(appealEvidenceAccessPreflight(x).code,"DUPLICATE_EVIDENCE_FINGERPRINT");});
test("exact evidence schema rejects unknown content fields and accessors",()=>{const x=appealEvidenceAccessBase();x.evidence[0].rawContent="private";assert.equal(appealEvidenceAccessPreflight(x).code,"EVIDENCE_SHAPE_INVALID");const y=appealEvidenceAccessBase();Object.defineProperty(y.reviewer,"authorizationStatus",{enumerable:true,get(){throw Error("hostile")}});assert.equal(appealEvidenceAccessPreflight(y).code,"SHAPE_INVALID");});
test("hostile proxies and arrays fail closed",()=>{const x=new Proxy(appealEvidenceAccessBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(appealEvidenceAccessPreflight(x),{outcome:"blocked",code:"INPUT_SHAPE"});const y=appealEvidenceAccessBase();y.evidence=new Proxy(y.evidence,{ownKeys(){throw Error("hostile")}});assert.equal(appealEvidenceAccessPreflight(y).outcome,"blocked");});
test("empty or oversized evidence list and malformed fingerprints fail closed",()=>{const x=appealEvidenceAccessBase();x.evidence=[];x.access.requestedEvidenceIds=[];assert.equal(appealEvidenceAccessPreflight(x).code,"SHAPE_INVALID");const y=appealEvidenceAccessBase();y.evidence=Array(6).fill(y.evidence[0]);y.access.requestedEvidenceIds=Array(6).fill("evidence-e1");assert.equal(appealEvidenceAccessPreflight(y).code,"SHAPE_INVALID");const z=appealEvidenceAccessBase();z.access.decisionFingerprint="bad";assert.equal(appealEvidenceAccessPreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");});
test("invalid clock fails closed",()=>{const x=appealEvidenceAccessBase();x.nowMs=-1;assert.equal(appealEvidenceAccessPreflight(x).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");});

test("appeal evidence review start cannot predate decision or appeal submission",()=>{const x=appealEvidenceAccessBase();x.appeal.reviewStartedAtMs=1700;assert.equal(appealEvidenceAccessPreflight(x).code,"APPEAL_REVIEW_NOT_ACTIVE");const y=appealEvidenceAccessBase();y.appeal.submittedAtMs=900;assert.equal(appealEvidenceAccessPreflight(y).code,"APPEAL_REVIEW_NOT_ACTIVE");const z=appealEvidenceAccessBase();z.appeal.submittedAtMs=4000;assert.equal(appealEvidenceAccessPreflight(z).code,"APPEAL_REVIEW_NOT_ACTIVE");});

import { creatorAppealAdjudicationPreflight as appealAdjudicationPreflight } from "../src/belybuz/orbit/creator-appeal-adjudication-preflight.js";
const appealAdjudicationBase=()=>({appeal:{appealId:"appeal-a1",decisionId:"decision-a1",creatorId:"creator-a1",tenantId:"tenant-a1",decisionVersion:"v4",decisionFingerprint:"a".repeat(64),status:"review_in_progress",submittedAtMs:1500,reviewerAssignedId:"reviewer-a1",reviewStartedAtMs:2000,reviewDeadlineAtMs:60000},decision:{decisionId:"decision-a1",creatorId:"creator-a1",tenantId:"tenant-a1",decisionVersion:"v4",decisionFingerprint:"a".repeat(64),status:"finalized",decidedAtMs:1000},reviewer:{reviewerId:"reviewer-a1",userId:"reviewer-a1",tenantId:"tenant-a1",role:"appeal_reviewer",authorizationStatus:"active",authorizationFingerprint:"b".repeat(64),authorizationExpiresAtMs:50000},scope:{appealId:"appeal-a1",creatorId:"creator-a1",tenantId:"tenant-a1",purpose:"creator_appeal_adjudication_preflight"},review:{reviewId:"review-a1",appealId:"appeal-a1",reviewerId:"reviewer-a1",tenantId:"tenant-a1",status:"completed",evidenceFingerprints:["c".repeat(64)],startedAtMs:2200,completedAtMs:2800},proposal:{proposalId:"proposal-a1",appealId:"appeal-a1",decisionId:"decision-a1",creatorId:"creator-a1",tenantId:"tenant-a1",decisionVersion:"v4",baseDecisionFingerprint:"a".repeat(64),reviewerId:"reviewer-a1",reviewId:"review-a1",evidenceFingerprints:["c".repeat(64)],outcome:"uphold",reasonCode:"decision_consistent",rationaleFingerprint:"d".repeat(64),proposedAtMs:2900,policyVersion:"policy-v1"},nowMs:3000});
test("appeal adjudication proposal preflight validates but never adjudicates",()=>{const r=appealAdjudicationPreflight(appealAdjudicationBase());assert.equal(r.outcome,"appeal_adjudication_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.outcomeProposed,"uphold");assert.equal(r.adjudicationAuthorized,false);assert.equal(r.adjudicationPerformed,false);assert.equal(r.decisionFinalized,false);assert.equal(r.decisionMutated,false);assert.equal(r.appealClosed,false);assert.equal(r.creatorNotified,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("proposal binds appeal, decision, creator, tenant, version and reviewer",()=>{for(const [path,value] of [["appealId","other"],["decisionId","other"],["creatorId","other"],["tenantId","other"],["decisionVersion","v3"],["reviewerId","other"]]){const x=appealAdjudicationBase();x.proposal[path]=value;assert.equal(appealAdjudicationPreflight(x).code,"PROPOSAL_BINDING_OR_POLICY_INVALID",path);}const y=appealAdjudicationBase();y.decision.decisionFingerprint="e".repeat(64);assert.equal(appealAdjudicationPreflight(y).code,"DECISION_BINDING_MISMATCH");});
test("completed review must bind reviewer, appeal and tenant",()=>{const x=appealAdjudicationBase();x.review.status="in_progress";assert.equal(appealAdjudicationPreflight(x).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");const y=appealAdjudicationBase();y.review.reviewerId="other";assert.equal(appealAdjudicationPreflight(y).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");const z=appealAdjudicationBase();z.review.tenantId="tenant-other";assert.equal(appealAdjudicationPreflight(z).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");});
test("review evidence fingerprint set must match exactly and remain unique",()=>{const x=appealAdjudicationBase();x.proposal.evidenceFingerprints=["e".repeat(64)];assert.equal(appealAdjudicationPreflight(x).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");const y=appealAdjudicationBase();y.review.evidenceFingerprints.push(y.review.evidenceFingerprints[0]);y.proposal.evidenceFingerprints.push(y.proposal.evidenceFingerprints[0]);assert.equal(appealAdjudicationPreflight(y).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");});
test("review chronology and appeal deadline are enforced",()=>{const x=appealAdjudicationBase();x.review.startedAtMs=1900;assert.equal(appealAdjudicationPreflight(x).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");const y=appealAdjudicationBase();y.review.completedAtMs=61000;assert.equal(appealAdjudicationPreflight(y).code,"REVIEW_COMPLETION_OR_EVIDENCE_BINDING_INVALID");const z=appealAdjudicationBase();z.proposal.proposedAtMs=2700;assert.equal(appealAdjudicationPreflight(z).code,"PROPOSAL_BINDING_OR_POLICY_INVALID");});
test("only allowlisted proposed outcomes and reason codes are accepted",()=>{for(const outcome of ["pay","publish","execute","unknown"]){const x=appealAdjudicationBase();x.proposal.outcome=outcome;assert.equal(appealAdjudicationPreflight(x).code,"PROPOSAL_BINDING_OR_POLICY_INVALID");}const y=appealAdjudicationBase();y.proposal.reasonCode="free_text";assert.equal(appealAdjudicationPreflight(y).code,"PROPOSAL_BINDING_OR_POLICY_INVALID");});
test("reviewer authorization snapshot and scope fail closed",()=>{const x=appealAdjudicationBase();x.reviewer.authorizationStatus="revoked";assert.equal(appealAdjudicationPreflight(x).code,"REVIEWER_AUTHORIZATION_NOT_CURRENT");const y=appealAdjudicationBase();y.scope.purpose="wrong";assert.equal(appealAdjudicationPreflight(y).code,"SCOPE_MISMATCH");const z=appealAdjudicationBase();z.reviewer.authorizationExpiresAtMs=3000;assert.equal(appealAdjudicationPreflight(z).code,"REVIEWER_AUTHORIZATION_NOT_CURRENT");});
test("unknown fields, accessor properties and hostile proxies are rejected",()=>{const x=appealAdjudicationBase();x.proposal.extra="raw";assert.equal(appealAdjudicationPreflight(x).code,"SHAPE_INVALID");const y=appealAdjudicationBase();Object.defineProperty(y.proposal,"outcome",{enumerable:true,get(){throw Error("hostile")}});assert.equal(appealAdjudicationPreflight(y).code,"SHAPE_INVALID");const z=new Proxy(appealAdjudicationBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(appealAdjudicationPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("malformed hashes, identifiers, times and arrays fail closed",()=>{const x=appealAdjudicationBase();x.proposal.rationaleFingerprint="bad";assert.equal(appealAdjudicationPreflight(x).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const y=appealAdjudicationBase();y.nowMs=-1;assert.equal(appealAdjudicationPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=appealAdjudicationBase();z.proposal.evidenceFingerprints=[];assert.equal(appealAdjudicationPreflight(z).code,"SHAPE_INVALID");});

import { creatorAppealOutcomeNoticePreflight as appealOutcomeNoticePreflight } from "../src/belybuz/orbit/creator-appeal-outcome-notice-preflight.js";
const appealOutcomeNoticeBase=()=>({appeal:{appealId:"appeal-n1",creatorId:"creator-n1",tenantId:"tenant-n1",decisionVersion:"v5",status:"closed",submittedAtMs:1500,closedAtMs:3200},decision:{decisionId:"decision-n1",appealId:"appeal-n1",creatorId:"creator-n1",tenantId:"tenant-n1",decisionVersion:"v5",baseDecisionFingerprint:"a".repeat(64),decisionFingerprint:"b".repeat(64),status:"finalized",outcome:"uphold",reasonCode:"decision_consistent",finalizedAtMs:3000},recipient:{userId:"creator-n1",creatorId:"creator-n1",tenantId:"tenant-n1",status:"active",notificationConsent:true,preferredChannel:"in_app",locale:"fr-FR",recipientFingerprint:"c".repeat(64)},scope:{appealId:"appeal-n1",creatorId:"creator-n1",tenantId:"tenant-n1",purpose:"creator_appeal_outcome_notice_preflight"},notice:{noticeId:"notice-n1",appealId:"appeal-n1",decisionId:"decision-n1",creatorId:"creator-n1",tenantId:"tenant-n1",decisionVersion:"v5",decisionFingerprint:"b".repeat(64),outcome:"uphold",reasonCode:"decision_consistent",templateId:"appeal_outcome_uphold_v1",channel:"in_app",locale:"fr-FR",recipientFingerprint:"c".repeat(64),contentFingerprint:"d".repeat(64),createdAtMs:3100,expiresAtMs:20000,policyVersion:"policy-v1"},nowMs:3300});
test("appeal outcome notice preflight validates a minimized notice without dispatch",()=>{const r=appealOutcomeNoticePreflight(appealOutcomeNoticeBase());assert.equal(r.outcome,"appeal_outcome_notice_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.recipientVerified,false);assert.equal(r.contentRendered,false);assert.equal(r.notificationQueued,false);assert.equal(r.notificationSent,false);assert.equal(r.appealDataDisclosed,false);assert.equal(r.decisionChanged,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("final appeal decision and notice bind version, fingerprint and scope",()=>{const x=appealOutcomeNoticeBase();x.notice.decisionVersion="v4";assert.equal(appealOutcomeNoticePreflight(x).code,"NOTICE_BINDING_OR_WINDOW_INVALID");const y=appealOutcomeNoticeBase();y.notice.decisionFingerprint="e".repeat(64);assert.equal(appealOutcomeNoticePreflight(y).code,"NOTICE_BINDING_OR_WINDOW_INVALID");const z=appealOutcomeNoticeBase();z.decision.tenantId="tenant-other";assert.equal(appealOutcomeNoticePreflight(z).code,"FINAL_DECISION_BINDING_INVALID");});
test("recipient status, consent, tenant and channel are required",()=>{for(const [k,v] of [["status","suspended"],["notificationConsent",false],["tenantId","tenant-other"],["preferredChannel","email"]]){const x=appealOutcomeNoticeBase();x.recipient[k]=v;assert.equal(appealOutcomeNoticePreflight(x).code,"RECIPIENT_OR_CONSENT_INVALID",k);}});
test("closed appeal chronology must follow finalized decision and current time",()=>{const x=appealOutcomeNoticeBase();x.appeal.closedAtMs=2900;assert.equal(appealOutcomeNoticePreflight(x).code,"APPEAL_NOT_CLOSED_OR_CHRONOLOGY_INVALID");const y=appealOutcomeNoticeBase();y.appeal.status="review_in_progress";assert.equal(appealOutcomeNoticePreflight(y).code,"APPEAL_NOT_CLOSED_OR_CHRONOLOGY_INVALID");const z=appealOutcomeNoticeBase();z.appeal.closedAtMs=4000;assert.equal(appealOutcomeNoticePreflight(z).code,"APPEAL_NOT_CLOSED_OR_CHRONOLOGY_INVALID");});
test("notice template, outcome, reason and purpose are strict allowlists",()=>{const x=appealOutcomeNoticeBase();x.notice.templateId="free_text_template";assert.equal(appealOutcomeNoticePreflight(x).code,"NOTICE_BINDING_OR_WINDOW_INVALID");const y=appealOutcomeNoticeBase();y.decision.outcome="pay";assert.equal(appealOutcomeNoticePreflight(y).code,"FINAL_DECISION_BINDING_INVALID");const z=appealOutcomeNoticeBase();z.scope.purpose="wrong";assert.equal(appealOutcomeNoticePreflight(z).code,"SCOPE_MISMATCH");});
test("notice recipient and bounded expiry must match",()=>{const x=appealOutcomeNoticeBase();x.notice.recipientFingerprint="e".repeat(64);assert.equal(appealOutcomeNoticePreflight(x).code,"NOTICE_BINDING_OR_WINDOW_INVALID");const y=appealOutcomeNoticeBase();y.notice.expiresAtMs=y.notice.createdAtMs+24*60*60*1000+1;assert.equal(appealOutcomeNoticePreflight(y).code,"NOTICE_BINDING_OR_WINDOW_INVALID");const z=appealOutcomeNoticeBase();z.notice.createdAtMs=2900;assert.equal(appealOutcomeNoticePreflight(z).code,"NOTICE_BINDING_OR_WINDOW_INVALID");});
test("raw message content and unknown fields are rejected",()=>{const x=appealOutcomeNoticeBase();x.notice.body="private evidence";assert.equal(appealOutcomeNoticePreflight(x).code,"SHAPE_INVALID");const y=appealOutcomeNoticeBase();Object.defineProperty(y.notice,"contentFingerprint",{enumerable:true,get(){throw Error("hostile")}});assert.equal(appealOutcomeNoticePreflight(y).code,"SHAPE_INVALID");});
test("hostile proxy and malformed identifiers, hashes or time fail closed",()=>{const x=new Proxy(appealOutcomeNoticeBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(appealOutcomeNoticePreflight(x),{outcome:"blocked",code:"INPUT_SHAPE"});const y=appealOutcomeNoticeBase();y.nowMs=-1;assert.equal(appealOutcomeNoticePreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=appealOutcomeNoticeBase();z.notice.contentFingerprint="bad";assert.equal(appealOutcomeNoticePreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");});

import { creatorAppealNoticeDeliveryPreflight as appealNoticeDeliveryPreflight } from "../src/belybuz/orbit/creator-appeal-notice-delivery-preflight.js";
const appealNoticeDeliveryBase=()=>({notice:{noticeId:"notice-d1",appealId:"appeal-d1",decisionId:"decision-d1",creatorId:"creator-d1",tenantId:"tenant-d1",decisionVersion:"v5",decisionFingerprint:"a".repeat(64),contentFingerprint:"b".repeat(64),channel:"in_app",locale:"fr-FR",status:"prepared",createdAtMs:3100,expiresAtMs:20000},recipient:{userId:"creator-d1",creatorId:"creator-d1",tenantId:"tenant-d1",status:"active",notificationConsent:true,preferredChannel:"in_app",recipientFingerprint:"c".repeat(64)},delivery:{deliveryId:"delivery-d1",noticeId:"notice-d1",creatorId:"creator-d1",tenantId:"tenant-d1",channel:"in_app",idempotencyFingerprint:"d".repeat(64),attemptNumber:1,attemptCount:0,state:"not_started",requestedAtMs:3200,expiresAtMs:5000},scope:{noticeId:"notice-d1",creatorId:"creator-d1",tenantId:"tenant-d1",purpose:"creator_appeal_notice_delivery_preflight"},nowMs:3300});
test("appeal notice delivery preflight validates but never dispatches",()=>{const r=appealNoticeDeliveryPreflight(appealNoticeDeliveryBase());assert.equal(r.outcome,"appeal_notice_delivery_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.attemptNumber,1);assert.equal(r.idempotencyVerified,false);assert.equal(r.recipientVerified,false);assert.equal(r.consentRechecked,false);assert.equal(r.dispatchAllowed,false);assert.equal(r.deliveryStarted,false);assert.equal(r.notificationSent,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("delivery notice, recipient, tenant, channel and scope bindings are exact",()=>{const x=appealNoticeDeliveryBase();x.delivery.noticeId="other";assert.equal(appealNoticeDeliveryPreflight(x).code,"DELIVERY_REQUEST_BINDING_OR_WINDOW_INVALID");const y=appealNoticeDeliveryBase();y.recipient.tenantId="tenant-other";assert.equal(appealNoticeDeliveryPreflight(y).code,"RECIPIENT_OR_CONSENT_INVALID");const z=appealNoticeDeliveryBase();z.scope.purpose="wrong";assert.equal(appealNoticeDeliveryPreflight(z).code,"SCOPE_MISMATCH");});
test("notice must be prepared, current and allowlisted",()=>{const x=appealNoticeDeliveryBase();x.notice.status="sent";assert.equal(appealNoticeDeliveryPreflight(x).code,"NOTICE_NOT_CURRENT_OR_DISPATCHABLE");const y=appealNoticeDeliveryBase();y.notice.expiresAtMs=3300;assert.equal(appealNoticeDeliveryPreflight(y).code,"NOTICE_NOT_CURRENT_OR_DISPATCHABLE");const z=appealNoticeDeliveryBase();z.notice.channel="email";assert.equal(appealNoticeDeliveryPreflight(z).code,"NOTICE_NOT_CURRENT_OR_DISPATCHABLE");});
test("consent and active recipient snapshot are required",()=>{const x=appealNoticeDeliveryBase();x.recipient.notificationConsent=false;assert.equal(appealNoticeDeliveryPreflight(x).code,"RECIPIENT_OR_CONSENT_INVALID");const y=appealNoticeDeliveryBase();y.recipient.status="suspended";assert.equal(appealNoticeDeliveryPreflight(y).code,"RECIPIENT_OR_CONSENT_INVALID");});
test("delivery state rejects sent, cancelled and unknown statuses",()=>{for(const state of ["sent","cancelled","failed","unknown"]){const x=appealNoticeDeliveryBase();x.delivery.state=state;assert.equal(appealNoticeDeliveryPreflight(x).code,"DELIVERY_STATE_NOT_RETRYABLE");}});
test("attempt number must be sequential and bounded to three",()=>{const x=appealNoticeDeliveryBase();x.delivery.attemptNumber=2;assert.equal(appealNoticeDeliveryPreflight(x).code,"DELIVERY_ATTEMPT_LIMIT_OR_SEQUENCE_INVALID");const y=appealNoticeDeliveryBase();y.delivery.attemptCount=3;y.delivery.attemptNumber=4;assert.equal(appealNoticeDeliveryPreflight(y).code,"DELIVERY_ATTEMPT_LIMIT_OR_SEQUENCE_INVALID");const z=appealNoticeDeliveryBase();z.delivery.attemptCount=2;z.delivery.attemptNumber=3;z.delivery.state="retry_pending";assert.equal(appealNoticeDeliveryPreflight(z).preflightValid,true);assert.equal(appealNoticeDeliveryPreflight(z).dispatchAllowed,false);});
test("delivery request window is short, future-safe and bounded by notice expiry",()=>{const x=appealNoticeDeliveryBase();x.delivery.expiresAtMs=x.delivery.requestedAtMs+5*60*1000+1;assert.equal(appealNoticeDeliveryPreflight(x).code,"DELIVERY_REQUEST_BINDING_OR_WINDOW_INVALID");const y=appealNoticeDeliveryBase();y.delivery.expiresAtMs=21000;assert.equal(appealNoticeDeliveryPreflight(y).code,"DELIVERY_REQUEST_BINDING_OR_WINDOW_INVALID");const z=appealNoticeDeliveryBase();z.delivery.requestedAtMs=3000;assert.equal(appealNoticeDeliveryPreflight(z).code,"DELIVERY_REQUEST_BINDING_OR_WINDOW_INVALID");});
test("strict schema rejects raw content, malformed fingerprints and hostile objects",()=>{const x=appealNoticeDeliveryBase();x.notice.body="secret";assert.equal(appealNoticeDeliveryPreflight(x).code,"SHAPE_INVALID");const y=appealNoticeDeliveryBase();y.delivery.idempotencyFingerprint="bad";assert.equal(appealNoticeDeliveryPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=new Proxy(appealNoticeDeliveryBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(appealNoticeDeliveryPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});

import { creatorAppealRetentionDispositionPreflight as appealRetentionPreflight } from "../src/belybuz/orbit/creator-appeal-retention-disposition-preflight.js";
const appealRetentionBase=()=>({appeal:{appealId:"appeal-r1",creatorId:"creator-r1",tenantId:"tenant-r1",status:"closed",closedAtMs:1000,decisionFingerprint:"a".repeat(64),retentionClass:"appeal_standard"},policy:{policyId:"retention-v1",version:"v1",fingerprint:"b".repeat(64),retentionClass:"appeal_standard",minimumRetentionDays:30,maximumRetentionDays:365,dispositionAllowlist:["delete","pseudonymize"],active:true},hold:{appealId:"appeal-r1",tenantId:"tenant-r1",legalHoldStatus:"none",holdFingerprint:"c".repeat(64),checkedAtMs:1000+30*86400000-1000,expiresAtMs:1000+30*86400000+60000},request:{requestId:"retention-request-r1",appealId:"appeal-r1",creatorId:"creator-r1",tenantId:"tenant-r1",disposition:"delete",requestedAtMs:2000,retainedUntilMs:1000+30*86400000,policyId:"retention-v1",policyVersion:"v1",policyFingerprint:"b".repeat(64),decisionFingerprint:"a".repeat(64),reasonCode:"retention_expired"},scope:{appealId:"appeal-r1",creatorId:"creator-r1",tenantId:"tenant-r1",purpose:"creator_appeal_retention_disposition_preflight"},nowMs:1000+30*86400000});
test("appeal retention disposition preflight validates but performs no deletion",()=>{const r=appealRetentionPreflight(appealRetentionBase());assert.equal(r.outcome,"appeal_retention_disposition_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.dispositionProposed,"delete");assert.equal(r.legalHoldVerified,false);assert.equal(r.retentionPolicyVerified,false);assert.equal(r.dispositionAuthorized,false);assert.equal(r.deletionAllowed,false);assert.equal(r.pseudonymizationAllowed,false);assert.equal(r.dataDeleted,false);assert.equal(r.dataChanged,false);assert.equal(r.auditWritten,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("legal hold blocks disposition and hold snapshot must be current",()=>{const x=appealRetentionBase();x.hold.legalHoldStatus="active";assert.equal(appealRetentionPreflight(x).code,"LEGAL_HOLD_CHECK_NOT_CLEAR_OR_CURRENT");const y=appealRetentionBase();y.hold.expiresAtMs=y.nowMs;assert.equal(appealRetentionPreflight(y).code,"LEGAL_HOLD_CHECK_NOT_CLEAR_OR_CURRENT");const z=appealRetentionBase();z.hold.checkedAtMs=z.nowMs-60*60*1000-1;assert.equal(appealRetentionPreflight(z).code,"LEGAL_HOLD_CHECK_NOT_CLEAR_OR_CURRENT");});
test("minimum retention period must have elapsed and remain within policy maximum",()=>{const x=appealRetentionBase();x.request.retainedUntilMs=x.appeal.closedAtMs+29*86400000;assert.equal(appealRetentionPreflight(x).code,"RETENTION_PERIOD_NOT_SATISFIED");const y=appealRetentionBase();y.request.retainedUntilMs=y.appeal.closedAtMs+366*86400000;y.nowMs=y.request.retainedUntilMs;assert.equal(appealRetentionPreflight(y).code,"RETENTION_PERIOD_NOT_SATISFIED");});
test("policy status, class, duration and disposition allowlist are validated",()=>{const x=appealRetentionBase();x.policy.active=false;assert.equal(appealRetentionPreflight(x).code,"RETENTION_POLICY_INVALID");const y=appealRetentionBase();y.policy.retentionClass="other";assert.equal(appealRetentionPreflight(y).code,"RETENTION_POLICY_INVALID");const z=appealRetentionBase();z.policy.minimumRetentionDays=10;assert.equal(appealRetentionPreflight(z).code,"RETENTION_POLICY_INVALID");const w=appealRetentionBase();w.policy.dispositionAllowlist=["delete","delete"];assert.equal(appealRetentionPreflight(w).code,"RETENTION_POLICY_INVALID");});
test("appeal, creator, tenant, policy, fingerprints and request scope are bound",()=>{const x=appealRetentionBase();x.request.tenantId="tenant-other";assert.equal(appealRetentionPreflight(x).code,"DISPOSITION_REQUEST_BINDING_INVALID");const y=appealRetentionBase();y.scope.purpose="wrong";assert.equal(appealRetentionPreflight(y).code,"SCOPE_MISMATCH");const z=appealRetentionBase();z.request.policyFingerprint="d".repeat(64);assert.equal(appealRetentionPreflight(z).code,"DISPOSITION_REQUEST_BINDING_INVALID");});
test("only allowlisted disposition reasons and modes are accepted",()=>{const x=appealRetentionBase();x.request.disposition="archive";assert.equal(appealRetentionPreflight(x).code,"DISPOSITION_REQUEST_BINDING_INVALID");const y=appealRetentionBase();y.request.reasonCode="free_text";assert.equal(appealRetentionPreflight(y).code,"DISPOSITION_REQUEST_BINDING_INVALID");});
test("closed appeal and chronology are required",()=>{const x=appealRetentionBase();x.appeal.status="open";assert.equal(appealRetentionPreflight(x).code,"APPEAL_NOT_CLOSED_OR_RETENTION_CLASS_INVALID");const y=appealRetentionBase();y.request.requestedAtMs=500;assert.equal(appealRetentionPreflight(y).code,"DISPOSITION_REQUEST_BINDING_INVALID");const z=appealRetentionBase();z.appeal.closedAtMs=z.nowMs+1;assert.equal(appealRetentionPreflight(z).code,"APPEAL_NOT_CLOSED_OR_RETENTION_CLASS_INVALID");});
test("malformed hashes, identifiers, times and arrays fail closed",()=>{const x=appealRetentionBase();x.policy.fingerprint="bad";assert.equal(appealRetentionPreflight(x).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const y=appealRetentionBase();y.nowMs=-1;assert.equal(appealRetentionPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=appealRetentionBase();z.policy.dispositionAllowlist=Array(2);assert.equal(appealRetentionPreflight(z).code,"SHAPE_INVALID");});
test("unknown fields, accessors and hostile proxies fail closed",()=>{const x=appealRetentionBase();x.request.rawData="sensitive";assert.equal(appealRetentionPreflight(x).code,"SHAPE_INVALID");const y=appealRetentionBase();Object.defineProperty(y.policy,"active",{enumerable:true,get(){throw Error("hostile")}});assert.equal(appealRetentionPreflight(y).code,"SHAPE_INVALID");const z=new Proxy(appealRetentionBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(appealRetentionPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});


import { creatorAppealLegalHoldSourcePreflight as legalHoldSourcePreflight } from "../src/belybuz/orbit/creator-appeal-legal-hold-source-preflight.js";
const legalHoldSourceBase=()=>{const nowMs=40*86400000+10000;return {appeal:{appealId:"appeal-hs1",creatorId:"creator-hs1",tenantId:"tenant-hs1",status:"closed",closedAtMs:1000,decisionFingerprint:"a".repeat(64),retentionClass:"appeal_standard"},holdSnapshot:{appealId:"appeal-hs1",tenantId:"tenant-hs1",legalHoldStatus:"none",holdFingerprint:"b".repeat(64),checkedAtMs:nowMs-5*60*1000,expiresAtMs:nowMs+20*60*1000,sourceRecordId:"record-hs1",sourceVersion:"v2",sourceFingerprint:"c".repeat(64)},source:{sourceId:"source-hs1",sourceType:"legal_hold_registry",sourceSystem:"authoritative_registry",authorityClass:"authoritative",accessBasis:"compliance_case_lookup",recordId:"record-hs1",recordVersion:"v2",recordFingerprint:"c".repeat(64),appealId:"appeal-hs1",creatorId:"creator-hs1",tenantId:"tenant-hs1",legalHoldStatus:"none",sourceOwnerId:"owner-hs1",createdAtMs:500,updatedAtMs:nowMs-6*60*1000,expiresAtMs:nowMs+12*60*60*1000},verification:{verificationId:"verify-hs1",verifierId:"reviewer-hs1",actorId:"reviewer-hs1",role:"legal_compliance",tenantId:"tenant-hs1",verifiedAtMs:nowMs-4*60*1000,expiresAtMs:nowMs+10*60*1000,method:"registry_readback",verificationFingerprint:"d".repeat(64),sourceRecordId:"record-hs1",sourceFingerprint:"c".repeat(64),conflictFree:true},scope:{appealId:"appeal-hs1",creatorId:"creator-hs1",tenantId:"tenant-hs1",requestActorId:"requester-hs1",purpose:"creator_appeal_legal_hold_source_preflight"},nowMs};};
test("legal-hold source preflight validates metadata but never proves the registry or legal hold",()=>{const r=legalHoldSourcePreflight(legalHoldSourceBase());assert.equal(r.outcome,"appeal_legal_hold_source_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.sourceSnapshotMetadataValidated,true);assert.equal(r.provenanceVerified,false);assert.equal(r.authoritativeSourceVerified,false);assert.equal(r.legalHoldVerified,false);assert.equal(r.dispositionAuthorized,false);assert.equal(r.deletionAllowed,false);assert.equal(r.pseudonymizationAllowed,false);assert.equal(r.dataChanged,false);assert.equal(r.auditWritten,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("legal-hold source type, system, authority and access basis are allowlisted",()=>{for(const [field,value] of [["sourceType","other"],["sourceSystem","untrusted"],["authorityClass","self_asserted"],["accessBasis","public_search"]]){const x=legalHoldSourceBase();x.source[field]=value;assert.equal(legalHoldSourcePreflight(x).code,"SOURCE_AUTHORITY_METADATA_INVALID");}});
test("source record ID, version, fingerprint and hold status must match",()=>{for(const [target,field,value] of [["source","recordId","other"],["source","recordVersion","v3"],["source","recordFingerprint","e".repeat(64)],["holdSnapshot","sourceRecordId","other"],["holdSnapshot","sourceVersion","v3"],["source","legalHoldStatus","active"]]){const x=legalHoldSourceBase();x[target][field]=value;assert.equal(legalHoldSourcePreflight(x).code,"SOURCE_RECORD_BINDING_OR_FRESHNESS_INVALID");}});
test("appeal, creator and tenant bindings are exact",()=>{const x=legalHoldSourceBase();x.source.creatorId="other";assert.equal(legalHoldSourcePreflight(x).code,"SOURCE_RECORD_BINDING_OR_FRESHNESS_INVALID");const y=legalHoldSourceBase();y.scope.tenantId="tenant-other";assert.equal(legalHoldSourcePreflight(y).code,"SCOPE_MISMATCH");const z=legalHoldSourceBase();z.holdSnapshot.appealId="appeal-other";assert.equal(legalHoldSourcePreflight(z).code,"HOLD_SNAPSHOT_INVALID");});
test("hold snapshot accepts only none or active and must be fresh",()=>{const x=legalHoldSourceBase();x.holdSnapshot.legalHoldStatus="unknown";assert.equal(legalHoldSourcePreflight(x).code,"HOLD_SNAPSHOT_INVALID");const y=legalHoldSourceBase();y.holdSnapshot.expiresAtMs=y.nowMs;assert.equal(legalHoldSourcePreflight(y).code,"HOLD_SNAPSHOT_INVALID");const z=legalHoldSourceBase();z.holdSnapshot.expiresAtMs=z.holdSnapshot.checkedAtMs+60*60*1000+1;assert.equal(legalHoldSourcePreflight(z).code,"HOLD_SNAPSHOT_INVALID");});
test("source chronology, freshness and expiry are bounded",()=>{const x=legalHoldSourceBase();x.source.updatedAtMs=x.nowMs+1;assert.equal(legalHoldSourcePreflight(x).code,"SOURCE_RECORD_BINDING_OR_FRESHNESS_INVALID");const y=legalHoldSourceBase();y.source.updatedAtMs=y.nowMs-24*60*60*1000-1;assert.equal(legalHoldSourcePreflight(y).code,"SOURCE_RECORD_BINDING_OR_FRESHNESS_INVALID");const z=legalHoldSourceBase();z.source.expiresAtMs=z.source.updatedAtMs+24*60*60*1000+1;assert.equal(legalHoldSourcePreflight(z).code,"SOURCE_RECORD_BINDING_OR_FRESHNESS_INVALID");});
test("verification record must bind, be fresh and remain within snapshot expiry",()=>{const x=legalHoldSourceBase();x.verification.sourceFingerprint="e".repeat(64);assert.equal(legalHoldSourcePreflight(x).code,"VERIFICATION_METADATA_INVALID");const y=legalHoldSourceBase();y.verification.verifiedAtMs=y.nowMs+1;assert.equal(legalHoldSourcePreflight(y).code,"VERIFICATION_METADATA_INVALID");const z=legalHoldSourceBase();z.verification.expiresAtMs=z.verification.verifiedAtMs+30*60*1000+1;assert.equal(legalHoldSourcePreflight(z).code,"VERIFICATION_METADATA_INVALID");});
test("verification role, method and conflict attestation are strict",()=>{const x=legalHoldSourceBase();x.verification.role="admin";assert.equal(legalHoldSourcePreflight(x).code,"VERIFICATION_METADATA_INVALID");const y=legalHoldSourceBase();y.verification.method="unreviewed";assert.equal(legalHoldSourcePreflight(y).code,"VERIFICATION_METADATA_INVALID");const z=legalHoldSourceBase();z.verification.conflictFree=false;assert.equal(legalHoldSourcePreflight(z).code,"VERIFICATION_METADATA_INVALID");});
test("verifier is distinct from creator, source owner and requester",()=>{for(const field of ["verifierId","actorId"]){for(const conflict of ["creator-hs1","owner-hs1","requester-hs1"]){const x=legalHoldSourceBase();x.verification[field]=conflict;if(field==="verifierId")x.verification.actorId=conflict;else x.verification.verifierId=conflict;assert.equal(legalHoldSourcePreflight(x).code,"REVIEWER_NOT_INDEPENDENT");}}});
test("verifier identity, tenant and purpose are bound",()=>{const x=legalHoldSourceBase();x.verification.verifierId="reviewer-other";assert.equal(legalHoldSourcePreflight(x).code,"VERIFICATION_METADATA_INVALID");const y=legalHoldSourceBase();y.verification.tenantId="tenant-other";assert.equal(legalHoldSourcePreflight(y).code,"VERIFICATION_METADATA_INVALID");const z=legalHoldSourceBase();z.scope.purpose="wrong";assert.equal(legalHoldSourcePreflight(z).code,"SCOPE_MISMATCH");});
test("raw proof, unknown fields, accessors and hostile proxies fail closed",()=>{const x=legalHoldSourceBase();x.source.rawProof="sensitive";assert.equal(legalHoldSourcePreflight(x).code,"SHAPE_INVALID");const y=legalHoldSourceBase();Object.defineProperty(y.verification,"conflictFree",{enumerable:true,get(){throw Error("hostile")}});assert.equal(legalHoldSourcePreflight(y).code,"SHAPE_INVALID");const z=new Proxy(legalHoldSourceBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(legalHoldSourcePreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("invalid IDs, fingerprints, unsafe times and inherited objects fail closed",()=>{const x=legalHoldSourceBase();x.source.recordId="bad id";assert.equal(legalHoldSourcePreflight(x).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const y=legalHoldSourceBase();y.nowMs=Number.MAX_SAFE_INTEGER+1;assert.equal(legalHoldSourcePreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=legalHoldSourceBase();z.source=Object.create(z.source);assert.equal(legalHoldSourcePreflight(z).code,"SHAPE_INVALID");});
test("result is privacy-minimized and contains no source, actor or raw identifiers",()=>{const r=legalHoldSourcePreflight(legalHoldSourceBase());assert.deepEqual(Object.keys(r).sort(),["authoritativeSourceVerified","auditWritten","dataChanged","deletionAllowed","dispositionAuthorized","executionAllowed","legalHoldVerified","outcome","paymentAuthorized","pseudonymizationAllowed","preflightValid","provenanceVerified","sourceSnapshotMetadataValidated"].sort());assert.equal(JSON.stringify(r).includes("record-hs1"),false);});

test("registry source may be created after appeal closure when chronology and freshness remain valid",()=>{const x=legalHoldSourceBase();x.source.createdAtMs=1500;assert.equal(legalHoldSourcePreflight(x).preflightValid,true);});


import { creatorAppealRetentionRecheckPreflight as retentionRecheckPreflight } from "../src/belybuz/orbit/creator-appeal-retention-recheck-preflight.js";
const retentionRecheckBase=()=>{const nowMs=40*86400000+10000;return {preflight:{appealId:"appeal-rr1",creatorId:"creator-rr1",tenantId:"tenant-rr1",appealVersion:"v4",decisionFingerprint:"a".repeat(64),appealStatus:"closed",policyId:"policy-rr1",policyVersion:"v2",policyFingerprint:"b".repeat(64),retentionClass:"appeal_standard",requestId:"request-rr1",requestFingerprint:"c".repeat(64),disposition:"delete",reasonCode:"retention_expired",proposedAtMs:nowMs-2*60*1000,holdStatus:"none",holdFingerprint:"d".repeat(64),holdSourceRecordId:"record-rr1",holdSourceVersion:"v3",holdSourceFingerprint:"e".repeat(64),holdCheckedAtMs:nowMs-3*60*1000,holdExpiresAtMs:nowMs+20*60*1000},current:{appealId:"appeal-rr1",creatorId:"creator-rr1",tenantId:"tenant-rr1",appealVersion:"v4",decisionFingerprint:"a".repeat(64),appealStatus:"closed",policyId:"policy-rr1",policyVersion:"v2",policyFingerprint:"b".repeat(64),retentionClass:"appeal_standard",policyActive:true,requestId:"request-rr1",requestFingerprint:"c".repeat(64),disposition:"delete",reasonCode:"retention_expired",observedAtMs:nowMs-30000,holdStatus:"none",holdFingerprint:"d".repeat(64),holdSourceRecordId:"record-rr1",holdSourceVersion:"v3",holdSourceFingerprint:"e".repeat(64),holdCheckedAtMs:nowMs-60*1000,holdExpiresAtMs:nowMs+15*60*1000},scope:{appealId:"appeal-rr1",creatorId:"creator-rr1",tenantId:"tenant-rr1",requestActorId:"actor-rr1",purpose:"creator_appeal_retention_recheck_preflight"},nowMs};};
test("retention recheck preflight validates matching fresh snapshots without authorizing disposition",()=>{const r=retentionRecheckPreflight(retentionRecheckBase());assert.equal(r.outcome,"appeal_retention_recheck_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.recheckPreflightValid,true);assert.equal(r.recheckComplete,false);assert.equal(r.legalHoldVerified,false);assert.equal(r.retentionPolicyVerified,false);assert.equal(r.dispositionAuthorized,false);assert.equal(r.deletionAllowed,false);assert.equal(r.pseudonymizationAllowed,false);assert.equal(r.dataDeleted,false);assert.equal(r.dataChanged,false);assert.equal(r.auditWritten,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("appeal version, decision fingerprint and scope cannot change",()=>{const x=retentionRecheckBase();x.current.appealVersion="v5";assert.equal(retentionRecheckPreflight(x).code,"DECISION_OR_SCOPE_CHANGED");const y=retentionRecheckBase();y.current.decisionFingerprint="f".repeat(64);assert.equal(retentionRecheckPreflight(y).code,"DECISION_OR_SCOPE_CHANGED");const z=retentionRecheckBase();z.current.creatorId="other";assert.equal(retentionRecheckPreflight(z).code,"DECISION_OR_SCOPE_CHANGED");});
test("retention policy must remain active and exact",()=>{for(const [field,value] of [["policyVersion","v3"],["policyFingerprint","f".repeat(64)],["policyId","other"],["retentionClass","appeal_sensitive"],["policyActive",false]]){const x=retentionRecheckBase();x.current[field]=value;assert.equal(retentionRecheckPreflight(x).code,"RETENTION_POLICY_CHANGED");}});
test("disposition request ID, fingerprint, mode and reason cannot change",()=>{const x=retentionRecheckBase();x.current.requestFingerprint="f".repeat(64);assert.equal(retentionRecheckPreflight(x).code,"DISPOSITION_REQUEST_CHANGED");const y=retentionRecheckBase();y.current.disposition="pseudonymize";assert.equal(retentionRecheckPreflight(y).code,"DISPOSITION_REQUEST_CHANGED");const z=retentionRecheckBase();z.current.reasonCode="other";assert.equal(retentionRecheckPreflight(z).code,"DISPOSITION_REQUEST_CHANGED");});
test("appeal reopening or a legal hold blocks the recheck",()=>{const x=retentionRecheckBase();x.current.appealStatus="open";assert.equal(retentionRecheckPreflight(x).code,"APPEAL_NOT_FINAL");const y=retentionRecheckBase();y.current.holdStatus="active";assert.equal(retentionRecheckPreflight(y).code,"LEGAL_HOLD_PRESENT");const z=retentionRecheckBase();z.preflight.holdStatus="active";assert.equal(retentionRecheckPreflight(z).code,"LEGAL_HOLD_PRESENT");});
test("hold snapshot fingerprint and source identity must remain unchanged",()=>{for(const [field,value] of [["holdFingerprint","f".repeat(64)],["holdSourceRecordId","other"],["holdSourceVersion","v4"],["holdSourceFingerprint","f".repeat(64)]]){const x=retentionRecheckBase();x.current[field]=value;assert.equal(retentionRecheckPreflight(x).code,"HOLD_SNAPSHOT_CHANGED");}});
test("current snapshot must be observed after the proposal and be recent",()=>{const x=retentionRecheckBase();x.current.holdCheckedAtMs=x.preflight.proposedAtMs;assert.equal(retentionRecheckPreflight(x).code,"HOLD_SNAPSHOT_CHANGED");const y=retentionRecheckBase();y.current.holdCheckedAtMs=y.nowMs-5*60*1000-1;assert.equal(retentionRecheckPreflight(y).code,"CURRENT_SNAPSHOT_STALE_OR_INVALID");const z=retentionRecheckBase();z.current.observedAtMs=z.nowMs+1;assert.equal(retentionRecheckPreflight(z).code,"CURRENT_SNAPSHOT_STALE_OR_INVALID");});
test("both proposal and current snapshots must remain unexpired and bounded",()=>{const x=retentionRecheckBase();x.preflight.holdExpiresAtMs=x.nowMs;assert.equal(retentionRecheckPreflight(x).code,"PREFLIGHT_SNAPSHOT_EXPIRED");const y=retentionRecheckBase();y.current.holdExpiresAtMs=y.nowMs;assert.equal(retentionRecheckPreflight(y).code,"CURRENT_SNAPSHOT_STALE_OR_INVALID");const z=retentionRecheckBase();z.current.holdExpiresAtMs=z.current.holdCheckedAtMs+60*60*1000+1;assert.equal(retentionRecheckPreflight(z).code,"CURRENT_SNAPSHOT_STALE_OR_INVALID");});
test("proposal age, future timestamps and scope purpose fail closed",()=>{const x=retentionRecheckBase();x.preflight.proposedAtMs=x.nowMs-5*60*1000-1;assert.equal(retentionRecheckPreflight(x).code,"PREFLIGHT_SNAPSHOT_EXPIRED");const y=retentionRecheckBase();y.preflight.proposedAtMs=y.nowMs+1;assert.equal(retentionRecheckPreflight(y).code,"PREFLIGHT_SNAPSHOT_EXPIRED");const z=retentionRecheckBase();z.scope.purpose="wrong";assert.equal(retentionRecheckPreflight(z).code,"SCOPE_MISMATCH");});
test("request and snapshot identities are tenant, appeal and creator bound",()=>{const x=retentionRecheckBase();x.current.tenantId="tenant-other";assert.equal(retentionRecheckPreflight(x).code,"DECISION_OR_SCOPE_CHANGED");const y=retentionRecheckBase();y.scope.appealId="appeal-other";assert.equal(retentionRecheckPreflight(y).code,"SCOPE_MISMATCH");const z=retentionRecheckBase();z.current.requestId="other";assert.equal(retentionRecheckPreflight(z).code,"DISPOSITION_REQUEST_CHANGED");});
test("strict schemas, malformed fingerprints, accessors and hostile proxies fail closed",()=>{const x=retentionRecheckBase();x.current.rawData="private";assert.equal(retentionRecheckPreflight(x).code,"SHAPE_INVALID");const y=retentionRecheckBase();y.current.policyFingerprint="bad";assert.equal(retentionRecheckPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=retentionRecheckBase();Object.defineProperty(z.preflight,"disposition",{enumerable:true,get(){throw Error("hostile")}});assert.equal(retentionRecheckPreflight(z).code,"SHAPE_INVALID");const w=new Proxy(retentionRecheckBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(retentionRecheckPreflight(w),{outcome:"blocked",code:"INPUT_SHAPE"});});

test("recheck observation timestamp itself must be current",()=>{const x=retentionRecheckBase();x.current.observedAtMs=x.nowMs-5*60*1000-1;assert.equal(retentionRecheckPreflight(x).code,"CURRENT_SNAPSHOT_STALE_OR_INVALID");});

import { appealDispositionApprovalQuorumPreflight as dispositionApprovalQuorumPreflight } from "../src/belybuz/orbit/appeal-disposition-approval-quorum-preflight.js";
const dispositionApprovalQuorumBase=()=>({proposal:{proposalId:"proposal-q1",appealId:"appeal-q1",creatorId:"creator-q1",tenantId:"tenant-q1",decisionFingerprint:"a".repeat(64),retentionPolicyFingerprint:"b".repeat(64),holdSnapshotFingerprint:"c".repeat(64),requestFingerprint:"d".repeat(64),mode:"pseudonymize",reasonCode:"retention_expired",status:"pending_approval",proposedAtMs:1000,expiresAtMs:90000,requesterId:"requester-q1",holdVerifierId:"verifier-q1",dataOwnerId:"owner-q1",policyVersion:"policy-v1"},recheck:{recheckId:"recheck-q1",proposalId:"proposal-q1",appealId:"appeal-q1",creatorId:"creator-q1",tenantId:"tenant-q1",requestFingerprint:"d".repeat(64),mode:"pseudonymize",status:"clear_recheck_valid",holdStatus:"clear",holdSnapshotFingerprint:"c".repeat(64),checkedAtMs:2000,expiresAtMs:5000},request:{requestId:"request-q1",proposalId:"proposal-q1",appealId:"appeal-q1",creatorId:"creator-q1",tenantId:"tenant-q1",requestFingerprint:"d".repeat(64),mode:"pseudonymize",reasonCode:"retention_expired",status:"pending_approval",requesterId:"requester-q1",requestedAtMs:2100,expiresAtMs:80000},approvals:[{approvalId:"approval-q1",approverId:"approver-q1",tenantId:"tenant-q1",role:"retention_authorizer",status:"active",decision:"approve",requestFingerprint:"d".repeat(64),authorizationFingerprint:"e".repeat(64),approvedAtMs:2200,expiresAtMs:70000},{approvalId:"approval-q2",approverId:"approver-q2",tenantId:"tenant-q1",role:"privacy_officer",status:"active",decision:"approve",requestFingerprint:"d".repeat(64),authorizationFingerprint:"f".repeat(64),approvedAtMs:2300,expiresAtMs:70000}],scope:{proposalId:"proposal-q1",creatorId:"creator-q1",tenantId:"tenant-q1",purpose:"appeal_disposition_approval_quorum_preflight"},nowMs:2400});
test("disposition quorum preflight accepts two distinct role-separated approvals but never authorizes execution",()=>{const r=dispositionApprovalQuorumPreflight(dispositionApprovalQuorumBase());assert.equal(r.outcome,"disposition_approval_quorum_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.approvalCount,2);assert.equal(r.approverSeparationChecked,true);assert.equal(r.approvalAuthorityVerified,false);assert.equal(r.legalHoldVerified,false);assert.equal(r.policyVerified,false);assert.equal(r.atomicRecheckPerformed,false);assert.equal(r.dispositionAuthorized,false);assert.equal(r.deletionPerformed,false);assert.equal(r.pseudonymizationPerformed,false);assert.equal(r.auditWritten,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("proposal, request, recheck, tenant and fingerprint binding are exact",()=>{const x=dispositionApprovalQuorumBase();x.request.requestFingerprint="e".repeat(64);assert.equal(dispositionApprovalQuorumPreflight(x).code,"REQUEST_BINDING_OR_WINDOW_INVALID");const y=dispositionApprovalQuorumBase();y.recheck.holdSnapshotFingerprint="e".repeat(64);assert.equal(dispositionApprovalQuorumPreflight(y).code,"RECHECK_OR_HOLD_BINDING_INVALID");const z=dispositionApprovalQuorumBase();z.approvals[0].tenantId="tenant-other";assert.equal(dispositionApprovalQuorumPreflight(z).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");});
test("two distinct approvers must be separated from requester, hold verifier and data owner",()=>{for(const person of ["requester-q1","verifier-q1","owner-q1","creator-q1"]){const x=dispositionApprovalQuorumBase();x.approvals[1].approverId=person;assert.equal(dispositionApprovalQuorumPreflight(x).code,"APPROVER_SEPARATION_INVALID",person);}const y=dispositionApprovalQuorumBase();y.approvals[1].approverId=y.approvals[0].approverId;assert.equal(dispositionApprovalQuorumPreflight(y).code,"APPROVER_SEPARATION_INVALID");});
test("approval roles must be allowlisted, diverse and active",()=>{const x=dispositionApprovalQuorumBase();x.approvals[1].role="retention_authorizer";assert.equal(dispositionApprovalQuorumPreflight(x).code,"APPROVAL_ROLE_DIVERSITY_OR_CHRONOLOGY_INVALID");const y=dispositionApprovalQuorumBase();y.approvals[0].role="admin";assert.equal(dispositionApprovalQuorumPreflight(y).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");const z=dispositionApprovalQuorumBase();z.approvals[0].status="revoked";assert.equal(dispositionApprovalQuorumPreflight(z).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");});
test("only explicit approve decision for exact request fingerprint is accepted",()=>{const x=dispositionApprovalQuorumBase();x.approvals[0].decision="reject";assert.equal(dispositionApprovalQuorumPreflight(x).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");const y=dispositionApprovalQuorumBase();y.approvals[1].requestFingerprint="e".repeat(64);assert.equal(dispositionApprovalQuorumPreflight(y).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");});
test("fresh clear hold recheck and short expiry required",()=>{const x=dispositionApprovalQuorumBase();x.recheck.holdStatus="active";assert.equal(dispositionApprovalQuorumPreflight(x).code,"RECHECK_OR_HOLD_BINDING_INVALID");const y=dispositionApprovalQuorumBase();y.recheck.expiresAtMs=2400+5*60*1000+1;assert.equal(dispositionApprovalQuorumPreflight(y).code,"RECHECK_OR_HOLD_BINDING_INVALID");const z=dispositionApprovalQuorumBase();z.recheck.checkedAtMs=z.nowMs+1;assert.equal(dispositionApprovalQuorumPreflight(z).code,"RECHECK_OR_HOLD_BINDING_INVALID");});
test("proposal and request expiry windows are bounded",()=>{const x=dispositionApprovalQuorumBase();x.proposal.expiresAtMs=x.proposal.proposedAtMs+24*60*60*1000+1;assert.equal(dispositionApprovalQuorumPreflight(x).code,"PROPOSAL_NOT_CURRENT_OR_POLICY_INVALID");const y=dispositionApprovalQuorumBase();y.request.expiresAtMs=90001;assert.equal(dispositionApprovalQuorumPreflight(y).code,"REQUEST_BINDING_OR_WINDOW_INVALID");const z=dispositionApprovalQuorumBase();z.approvals[0].expiresAtMs=2400;assert.equal(dispositionApprovalQuorumPreflight(z).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");});
test("strict scope, allowlisted modes and reasons fail closed",()=>{const x=dispositionApprovalQuorumBase();x.scope.purpose="wrong";assert.equal(dispositionApprovalQuorumPreflight(x).code,"SCOPE_MISMATCH");const y=dispositionApprovalQuorumBase();y.proposal.mode="execute";assert.equal(dispositionApprovalQuorumPreflight(y).code,"PROPOSAL_NOT_CURRENT_OR_POLICY_INVALID");const z=dispositionApprovalQuorumBase();z.proposal.reasonCode="freeform";assert.equal(dispositionApprovalQuorumPreflight(z).code,"PROPOSAL_NOT_CURRENT_OR_POLICY_INVALID");});
test("unknown fields, malformed values and hostile objects reject",()=>{const x=dispositionApprovalQuorumBase();x.proposal.rawData="secret";assert.equal(dispositionApprovalQuorumPreflight(x).code,"SHAPE_INVALID");const y=dispositionApprovalQuorumBase();y.proposal.requestFingerprint="bad";assert.equal(dispositionApprovalQuorumPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=new Proxy(dispositionApprovalQuorumBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(dispositionApprovalQuorumPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("approval chronology and bounded approval expiry are enforced",()=>{const x=dispositionApprovalQuorumBase();x.approvals[0].approvedAtMs=1900;assert.equal(dispositionApprovalQuorumPreflight(x).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");const y=dispositionApprovalQuorumBase();y.approvals[1].approvedAtMs=90000;assert.equal(dispositionApprovalQuorumPreflight(y).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");const z=dispositionApprovalQuorumBase();z.approvals[1].expiresAtMs=90001;assert.equal(dispositionApprovalQuorumPreflight(z).code,"APPROVAL_BINDING_OR_AUTH_SNAPSHOT_INVALID");});
import { appealDispositionAuditRecordPreflight as dispositionAuditRecordPreflight } from "../src/belybuz/orbit/appeal-disposition-audit-record-preflight.js";
const dispositionAuditRecordBase=()=>({proposal:{proposalId:"proposal-audit1",appealId:"appeal-audit1",creatorId:"creator-audit1",tenantId:"tenant-audit1",decisionFingerprint:"a".repeat(64),retentionPolicyFingerprint:"b".repeat(64),holdSnapshotFingerprint:"c".repeat(64),requestFingerprint:"d".repeat(64),mode:"delete",reasonCode:"retention_expired",status:"pending_approval",proposedAtMs:1000,expiresAtMs:90000,requesterId:"requester-audit1",holdVerifierId:"verifier-audit1",dataOwnerId:"owner-audit1",policyVersion:"policy-v1"},request:{requestId:"request-audit1",proposalId:"proposal-audit1",appealId:"appeal-audit1",creatorId:"creator-audit1",tenantId:"tenant-audit1",requestFingerprint:"d".repeat(64),mode:"delete",reasonCode:"retention_expired",status:"pending_approval",requesterId:"requester-audit1",requestedAtMs:2100,expiresAtMs:80000},recheck:{recheckId:"recheck-audit1",proposalId:"proposal-audit1",appealId:"appeal-audit1",creatorId:"creator-audit1",tenantId:"tenant-audit1",requestFingerprint:"d".repeat(64),mode:"delete",status:"clear_recheck_valid",holdStatus:"clear",holdSnapshotFingerprint:"c".repeat(64),checkedAtMs:2000,expiresAtMs:5000},approvals:[{approvalId:"approval-audit1",approverId:"approver-audit1",tenantId:"tenant-audit1",role:"retention_authorizer",status:"active",decision:"approve",requestFingerprint:"d".repeat(64),authorizationFingerprint:"e".repeat(64),approvedAtMs:2200,expiresAtMs:70000},{approvalId:"approval-audit2",approverId:"approver-audit2",tenantId:"tenant-audit1",role:"privacy_officer",status:"active",decision:"approve",requestFingerprint:"d".repeat(64),authorizationFingerprint:"f".repeat(64),approvedAtMs:2300,expiresAtMs:70000}],recorder:{recorderId:"audit-recorder1",tenantId:"tenant-audit1",role:"audit_recorder",status:"active",authorizationFingerprint:"1".repeat(64),authorizationExpiresAtMs:60000},audit:{auditId:"audit-event1",eventType:"retention_disposition_approval_preflight",proposalId:"proposal-audit1",requestId:"request-audit1",recheckId:"recheck-audit1",appealId:"appeal-audit1",creatorId:"creator-audit1",tenantId:"tenant-audit1",requestFingerprint:"d".repeat(64),decisionFingerprint:"a".repeat(64),retentionPolicyFingerprint:"b".repeat(64),holdSnapshotFingerprint:"c".repeat(64),mode:"delete",reasonCode:"retention_expired",approvalIds:["approval-audit1","approval-audit2"],approvalAuthorizationFingerprints:["e".repeat(64),"f".repeat(64)],approverIds:["approver-audit1","approver-audit2"],recorderId:"audit-recorder1",recorderAuthorizationFingerprint:"1".repeat(64),sequenceNumber:7,previousRecordFingerprint:"2".repeat(64),recordFingerprint:"3".repeat(64),idempotencyFingerprint:"4".repeat(64),status:"prepared",executionStatus:"not_executed",dispositionStatus:"not_authorized",createdAtMs:2400,expiresAtMs:5000,policyVersion:"policy-v1"},scope:{auditId:"audit-event1",proposalId:"proposal-audit1",creatorId:"creator-audit1",tenantId:"tenant-audit1",purpose:"appeal_disposition_audit_record_preflight"},nowMs:2500});
test("audit record preparation preflight validates but never writes or executes",()=>{const r=dispositionAuditRecordPreflight(dispositionAuditRecordBase());assert.equal(r.outcome,"disposition_audit_record_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.sequenceNumber,7);assert.equal(r.appendOnlyVerified,false);assert.equal(r.recordFingerprintVerified,false);assert.equal(r.idempotencyVerified,false);assert.equal(r.auditWriteAuthorized,false);assert.equal(r.auditWritten,false);assert.equal(r.dispositionAuthorized,false);assert.equal(r.deletionPerformed,false);assert.equal(r.pseudonymizationPerformed,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("audit event binds proposal, request, recheck, decision, policy, hold and tenant",()=>{const x=dispositionAuditRecordBase();x.audit.requestFingerprint="5".repeat(64);assert.equal(dispositionAuditRecordPreflight(x).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");const y=dispositionAuditRecordBase();y.audit.recheckId="other";assert.equal(dispositionAuditRecordPreflight(y).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");const z=dispositionAuditRecordBase();z.audit.tenantId="tenant-other";assert.equal(dispositionAuditRecordPreflight(z).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");});
test("audit approvals must reference both exact approval snapshots",()=>{const x=dispositionAuditRecordBase();x.audit.approvalIds[0]="wrong";assert.equal(dispositionAuditRecordPreflight(x).code,"AUDIT_APPROVAL_REFERENCES_INVALID");const y=dispositionAuditRecordBase();y.audit.approverIds[1]=y.audit.approverIds[0];assert.equal(dispositionAuditRecordPreflight(y).code,"AUDIT_APPROVAL_REFERENCES_INVALID");const z=dispositionAuditRecordBase();z.audit.approvalAuthorizationFingerprints[1]="9".repeat(64);assert.equal(dispositionAuditRecordPreflight(z).code,"AUDIT_APPROVAL_REFERENCES_INVALID");});
test("audit recorder role, tenant, active status and separation are required",()=>{const x=dispositionAuditRecordBase();x.recorder.role="admin";assert.equal(dispositionAuditRecordPreflight(x).code,"AUDIT_RECORDER_AUTHORIZATION_INVALID");const y=dispositionAuditRecordBase();y.recorder.recorderId="requester-audit1";assert.equal(dispositionAuditRecordPreflight(y).code,"AUDIT_RECORDER_AUTHORIZATION_INVALID");const z=dispositionAuditRecordBase();z.recorder.status="revoked";assert.equal(dispositionAuditRecordPreflight(z).code,"AUDIT_RECORDER_AUTHORIZATION_INVALID");});
test("prepared event explicitly cannot claim authorization or execution",()=>{for(const [k,v] of [["status","written"],["executionStatus","executed"],["dispositionStatus","authorized"]]){const x=dispositionAuditRecordBase();x.audit[k]=v;assert.equal(dispositionAuditRecordPreflight(x).code,"AUDIT_STATUS_OR_SCOPE_INVALID",k);}});
test("event chronology and expiry window are bounded",()=>{const x=dispositionAuditRecordBase();x.audit.createdAtMs=x.nowMs+1;assert.equal(dispositionAuditRecordPreflight(x).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");const y=dispositionAuditRecordBase();y.audit.expiresAtMs=y.audit.createdAtMs+5*60*1000+1;assert.equal(dispositionAuditRecordPreflight(y).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");const z=dispositionAuditRecordBase();z.audit.createdAtMs=z.audit.expiresAtMs+1;assert.equal(dispositionAuditRecordPreflight(z).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");});
test("audit chain identifiers, fingerprint fields and sequence are required",()=>{const x=dispositionAuditRecordBase();x.audit.sequenceNumber=0;assert.equal(dispositionAuditRecordPreflight(x).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const y=dispositionAuditRecordBase();y.audit.previousRecordFingerprint="bad";assert.equal(dispositionAuditRecordPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=dispositionAuditRecordBase();z.audit.idempotencyFingerprint="bad";assert.equal(dispositionAuditRecordPreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");});
test("scope and event allowlist are strict",()=>{const x=dispositionAuditRecordBase();x.audit.eventType="delete";assert.equal(dispositionAuditRecordPreflight(x).code,"AUDIT_EVENT_BINDING_OR_WINDOW_INVALID");const y=dispositionAuditRecordBase();y.scope.purpose="wrong";assert.equal(dispositionAuditRecordPreflight(y).code,"AUDIT_STATUS_OR_SCOPE_INVALID");});
test("raw personal data, unknown keys, accessors and hostile proxies reject",()=>{const x=dispositionAuditRecordBase();x.audit.description="contains private details";assert.equal(dispositionAuditRecordPreflight(x).code,"SHAPE_INVALID");const y=dispositionAuditRecordBase();Object.defineProperty(y.audit,"recordFingerprint",{enumerable:true,get(){throw Error("hostile")}});assert.equal(dispositionAuditRecordPreflight(y).code,"SHAPE_INVALID");const z=new Proxy(dispositionAuditRecordBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(dispositionAuditRecordPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("malformed hashes, identifiers, times and arrays fail closed",()=>{const x=dispositionAuditRecordBase();x.audit.approvalIds=[];assert.equal(dispositionAuditRecordPreflight(x).code,"SHAPE_INVALID");const y=dispositionAuditRecordBase();y.nowMs=-1;assert.equal(dispositionAuditRecordPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=dispositionAuditRecordBase();z.audit.creatorId="bad id";assert.equal(dispositionAuditRecordPreflight(z).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");});

test("audit preparation independently validates both approval snapshots",()=>{const x=dispositionAuditRecordBase();x.approvals[0].status="revoked";assert.equal(dispositionAuditRecordPreflight(x).code,"APPROVAL_SNAPSHOT_INVALID");const y=dispositionAuditRecordBase();y.approvals[1].role="retention_authorizer";assert.equal(dispositionAuditRecordPreflight(y).code,"APPROVAL_SNAPSHOT_INVALID");const z=dispositionAuditRecordBase();z.approvals[0].requestFingerprint="5".repeat(64);assert.equal(dispositionAuditRecordPreflight(z).code,"APPROVAL_SNAPSHOT_INVALID");});
test("audit approval actor separation is enforced even when referenced IDs match",()=>{const x=dispositionAuditRecordBase();x.approvals[0].approverId="requester-audit1";x.audit.approverIds[0]="requester-audit1";x.audit.approvalIds[0]=x.approvals[0].approvalId;assert.equal(dispositionAuditRecordPreflight(x).code,"APPROVAL_SNAPSHOT_INVALID");const y=dispositionAuditRecordBase();y.recorder.recorderId=y.approvals[1].approverId;assert.equal(dispositionAuditRecordPreflight(y).code,"AUDIT_RECORDER_AUTHORIZATION_INVALID");});
test("request and recheck must bind creator, appeal, tenant and proposal chronology",()=>{const x=dispositionAuditRecordBase();x.request.creatorId="other";assert.equal(dispositionAuditRecordPreflight(x).code,"REQUEST_BINDING_INVALID");const y=dispositionAuditRecordBase();y.recheck.tenantId="tenant-other";assert.equal(dispositionAuditRecordPreflight(y).code,"RECHECK_OR_HOLD_BINDING_INVALID");const z=dispositionAuditRecordBase();z.recheck.checkedAtMs=999;assert.equal(dispositionAuditRecordPreflight(z).code,"RECHECK_OR_HOLD_BINDING_INVALID");});

import { appealDispositionAuditChainAppendPreflight as auditChainAppendPreflight } from "../src/belybuz/orbit/appeal-disposition-audit-chain-append-preflight.js";
const auditChainAppendBase=()=>({audit:{auditId:"audit-chain1",eventType:"retention_disposition_approval_preflight",proposalId:"proposal-chain1",requestId:"request-chain1",recheckId:"recheck-chain1",appealId:"appeal-chain1",creatorId:"creator-chain1",tenantId:"tenant-chain1",recordFingerprint:"a".repeat(64),idempotencyFingerprint:"b".repeat(64),sequenceNumber:12,previousRecordFingerprint:"c".repeat(64),status:"prepared",executionStatus:"not_executed",dispositionStatus:"not_authorized",createdAtMs:2000,expiresAtMs:30000},ledger:{tenantId:"tenant-chain1",status:"snapshot_verified",lastSequence:11,lastRecordFingerprint:"c".repeat(64),chainFingerprint:"d".repeat(64),ledgerFingerprint:"e".repeat(64),observedAtMs:1800,expiresAtMs:4000,idempotencyStatus:"not_found",idempotencyFingerprint:"b".repeat(64),eventIdCollision:false},lease:{leaseId:"lease-chain1",tenantId:"tenant-chain1",status:"reserved",auditId:"audit-chain1",sequenceNumber:12,previousRecordFingerprint:"c".repeat(64),idempotencyFingerprint:"b".repeat(64),acquiredAtMs:1900,expiresAtMs:2500},scope:{auditId:"audit-chain1",tenantId:"tenant-chain1",purpose:"appeal_disposition_audit_chain_append_preflight"},nowMs:2100});
test("audit chain append preflight validates metadata but never writes",()=>{const r=auditChainAppendPreflight(auditChainAppendBase());assert.equal(r.outcome,"audit_chain_append_preflight_valid");assert.equal(r.preflightValid,true);assert.equal(r.sequenceNumber,12);assert.equal(r.chainContinuityMetadataMatched,true);assert.equal(r.ledgerSnapshotVerified,false);assert.equal(r.chainCryptographicallyVerified,false);assert.equal(r.idempotencyLedgerVerified,false);assert.equal(r.leaseVerified,false);assert.equal(r.appendAuthorized,false);assert.equal(r.auditWritten,false);assert.equal(r.dispositionAuthorized,false);assert.equal(r.deletionPerformed,false);assert.equal(r.pseudonymizationPerformed,false);assert.equal(r.paymentAuthorized,false);assert.equal(r.executionAllowed,false);});
test("sequence and predecessor fingerprint must continue the ledger snapshot",()=>{const x=auditChainAppendBase();x.audit.sequenceNumber=13;assert.equal(auditChainAppendPreflight(x).code,"AUDIT_CHAIN_CONTINUITY_MISMATCH");const y=auditChainAppendBase();y.audit.previousRecordFingerprint="f".repeat(64);assert.equal(auditChainAppendPreflight(y).code,"AUDIT_CHAIN_CONTINUITY_MISMATCH");const z=auditChainAppendBase();z.ledger.lastSequence=12;assert.equal(auditChainAppendPreflight(z).code,"AUDIT_CHAIN_CONTINUITY_MISMATCH");});
test("ledger snapshot must be fresh, tenant bound and collision free",()=>{const x=auditChainAppendBase();x.ledger.tenantId="tenant-other";assert.equal(auditChainAppendPreflight(x).code,"LEDGER_SNAPSHOT_NOT_CURRENT_OR_IDEMPOTENCY_CONFLICT");const y=auditChainAppendBase();y.ledger.idempotencyStatus="found";assert.equal(auditChainAppendPreflight(y).code,"LEDGER_SNAPSHOT_NOT_CURRENT_OR_IDEMPOTENCY_CONFLICT");const z=auditChainAppendBase();z.ledger.expiresAtMs=1800+2*60*1000+1;assert.equal(auditChainAppendPreflight(z).code,"LEDGER_SNAPSHOT_NOT_CURRENT_OR_IDEMPOTENCY_CONFLICT");});
test("idempotency fingerprint and collision flag bind exact audit",()=>{const x=auditChainAppendBase();x.ledger.idempotencyFingerprint="f".repeat(64);assert.equal(auditChainAppendPreflight(x).code,"LEDGER_SNAPSHOT_NOT_CURRENT_OR_IDEMPOTENCY_CONFLICT");const y=auditChainAppendBase();y.ledger.eventIdCollision=true;assert.equal(auditChainAppendPreflight(y).code,"LEDGER_SNAPSHOT_NOT_CURRENT_OR_IDEMPOTENCY_CONFLICT");});
test("append lease binds tenant, audit, sequence, predecessor and idempotency key",()=>{for(const [k,v] of [["auditId","other"],["tenantId","tenant-other"],["sequenceNumber",13],["previousRecordFingerprint","f".repeat(64)],["idempotencyFingerprint","f".repeat(64)]]){const x=auditChainAppendBase();x.lease[k]=v;assert.equal(auditChainAppendPreflight(x).code,"APPEND_LEASE_BINDING_OR_WINDOW_INVALID",k);}});
test("lease state and short expiry window are required",()=>{const x=auditChainAppendBase();x.lease.status="expired";assert.equal(auditChainAppendPreflight(x).code,"APPEND_LEASE_BINDING_OR_WINDOW_INVALID");const y=auditChainAppendBase();y.lease.expiresAtMs=y.lease.acquiredAtMs+60*1000+1;assert.equal(auditChainAppendPreflight(y).code,"APPEND_LEASE_BINDING_OR_WINDOW_INVALID");const z=auditChainAppendBase();z.lease.expiresAtMs=2100;assert.equal(auditChainAppendPreflight(z).code,"APPEND_LEASE_BINDING_OR_WINDOW_INVALID");});
test("prepared event must not claim audit write, authorization or execution",()=>{for(const [k,v] of [["status","written"],["executionStatus","executed"],["dispositionStatus","authorized"]]){const x=auditChainAppendBase();x.audit[k]=v;assert.equal(auditChainAppendPreflight(x).code,"AUDIT_EVENT_NOT_PREPARED_OR_CURRENT",k);}});
test("strict scope and purpose are required",()=>{const x=auditChainAppendBase();x.scope.purpose="wrong";assert.equal(auditChainAppendPreflight(x).code,"SCOPE_MISMATCH");const y=auditChainAppendBase();y.scope.tenantId="tenant-other";assert.equal(auditChainAppendPreflight(y).code,"SCOPE_MISMATCH");});
test("unknown fields, malformed hashes, unsafe times and hostile objects reject",()=>{const x=auditChainAppendBase();x.audit.rawPayload="private";assert.equal(auditChainAppendPreflight(x).code,"SHAPE_INVALID");const y=auditChainAppendBase();y.ledger.chainFingerprint="bad";assert.equal(auditChainAppendPreflight(y).code,"IDENTITY_TIME_OR_FINGERPRINT_INVALID");const z=new Proxy(auditChainAppendBase(),{ownKeys(){throw Error("hostile")}});assert.deepEqual(auditChainAppendPreflight(z),{outcome:"blocked",code:"INPUT_SHAPE"});});
test("audit and lease chronology plus expiry are bounded",()=>{const x=auditChainAppendBase();x.audit.createdAtMs=2101;assert.equal(auditChainAppendPreflight(x).code,"AUDIT_EVENT_NOT_PREPARED_OR_CURRENT");const y=auditChainAppendBase();y.audit.expiresAtMs=2100;assert.equal(auditChainAppendPreflight(y).code,"AUDIT_EVENT_NOT_PREPARED_OR_CURRENT");const z=auditChainAppendBase();z.lease.acquiredAtMs=2101;assert.equal(auditChainAppendPreflight(z).code,"APPEND_LEASE_BINDING_OR_WINDOW_INVALID");});
