import test from "node:test";
import assert from "node:assert/strict";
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
    ledger: { version: 4, reservations: [existingReservation()] },
    candidate: { ...reservationFixture().candidate, estimate: { costMinor: 65, units: 6, durationSeconds: 70, currency: "EUR" } },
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

test("same-scope idempotency replay returns original reservation without another reservation", () => {
  const old = existingReservation({ idempotencyKey: "key-1", fingerprint: "a".repeat(64), reservationId: "res-original", estimate: reservationFixture().candidate.estimate });
  const result = evaluateReservation(reservationFixture({ ledger: { version: 9, reservations: [old] }, expectedVersion: 9 }));
  assert.equal(result.outcome, "replay");
  assert.equal(result.reservationId, "res-original");
  assert.equal(result.status, "reserved");
});

test("same idempotency key with changed fingerprint or estimate conflicts", () => {
  const old = existingReservation({ idempotencyKey: "key-1", fingerprint: "a".repeat(64), estimate: reservationFixture().candidate.estimate });
  const changed = evaluateReservation(reservationFixture({ candidate: { ...reservationFixture().candidate, fingerprint: "c".repeat(64) }, ledger: { version: 4, reservations: [old] } }));
  assert.equal(changed.outcome, "conflict");
  assert.equal(changed.code, "IDEMPOTENCY_CONTENT_MISMATCH");
  const changedEstimate = evaluateReservation(reservationFixture({ candidate: { ...reservationFixture().candidate, estimate: { costMinor: 11, units: 2, durationSeconds: 30, currency: "EUR" } }, ledger: { version: 4, reservations: [old] } }));
  assert.equal(changedEstimate.outcome, "conflict");
  assert.equal(changedEstimate.code, "IDEMPOTENCY_CONTENT_MISMATCH");
});

test("same idempotency key in another tenant is isolated and does not reveal the foreign record", () => {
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

test("expired and released reservations are excluded from cap totals", () => {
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

test("duplicate scoped ledger idempotency keys and reservation IDs fail closed", () => {
  const one = existingReservation();
  const two = existingReservation({ reservationId: "res-2" });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [one, two] } })).outcome, "invalid");
  const three = existingReservation({ idempotencyKey: "key-other" });
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [one, three] } })).outcome, "invalid");
});

test("malformed persisted and accessor records fail closed", () => {
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: [{ ...existingReservation(), unknown: true }] } })).outcome, "invalid");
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
  assert.equal(evaluateReservation({ ...reservationFixture(), extra: true }).outcome, "invalid");
  const inherited = Object.create({ tenantId: "tenant-1" });
  inherited.ownerId = "owner-1";
  assert.equal(evaluateReservation(reservationFixture({ scope: inherited })).outcome, "invalid");
  const overflow = reservationFixture({ usage: { costMinor: Number.MAX_SAFE_INTEGER, units: 0, durationSeconds: 0 } });
  assert.equal(evaluateReservation(overflow).outcome, "invalid");
});

test("candidate requires bounded identifiers, fingerprint and future expiry", () => {
  const bad = { ...reservationFixture().candidate, fingerprint: "not-sha", expiresAtMs: 1000, reservationId: " " };
  const result = evaluateReservation(reservationFixture({ candidate: bad }));
  assert.equal(result.outcome, "invalid");
  assert.ok(result.codes.includes("INVALID_FINGERPRINT"));
  assert.ok(result.codes.includes("INVALID_EXPIRY"));
  assert.ok(result.codes.includes("INVALID_RESERVATION_ID"));
});

test("snapshot record count is bounded and ledger reservations must be an array", () => {
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: "not-array" } })).outcome, "invalid");
  assert.equal(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: Array(1001).fill(existingReservation()) } })).outcome, "invalid");
});

test("preflight returns eligibility only and never manufactures or persists a reservation", () => {
  const result = evaluateReservation(reservationFixture());
  assert.equal(result.outcome, "eligible");
  assert.equal("reservation" in result, false);
  assert.equal("execute" in result, false);
  assert.equal("persist" in result, false);
});

test("reservation preflight catches hostile proxy traps and fails closed", () => {
  const hostileArray = new Proxy([], { get(target, key) { if (key === "length") throw new Error("hostile proxy"); return Reflect.get(target, key); } });
  assert.deepEqual(evaluateReservation(reservationFixture({ ledger: { version: 4, reservations: hostileArray } })), { outcome: "invalid", codes: ["UNSAFE_INPUT"] });
  const hostileInput = new Proxy(reservationFixture(), { ownKeys() { throw new Error("hostile input"); } });
  assert.deepEqual(evaluateReservation(hostileInput), { outcome: "invalid", codes: ["INPUT_SHAPE"] });
});
