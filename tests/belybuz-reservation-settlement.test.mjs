import test from "node:test";
import assert from "node:assert/strict";
import { settleReservation } from "../src/belybuz/orbit/reservation-settlement.js";

const settlementBase = () => ({
  reservation: {
    reservationId: "res-1", idempotencyKey: "key-1", fingerprint: "a".repeat(64),
    tenantId: "tenant-1", ownerId: "owner-1",
    estimate: { costMinor: 100, units: 4, durationSeconds: 60, currency: "EUR" },
    expiresAtMs: 2000, status: "reserved", version: 3
  },
  scope: { tenantId: "tenant-1", ownerId: "owner-1" },
  actor: { role: "usage_meter", actorId: "meter-1", tenantId: "tenant-1", userId: null },
  action: "consumed",
  actual: { costMinor: 80, units: 3, durationSeconds: 45, currency: "EUR" },
  expectedVersion: 3,
  nowMs: 1000
});

test("settlement consumes reservation with actual usage and increments version", () => {
  const r = settleReservation(settlementBase());
  assert.equal(r.outcome, "transition");
  assert.equal(r.reservation.status, "consumed");
  assert.equal(r.reservation.version, 4);
  assert.deepEqual(r.reservation.actual, settlementBase().actual);
  assert.equal(r.overrun, false);
});

test("consumption is accepted only strictly before the reservation expiry", () => {
  const before = settlementBase();
  before.nowMs = before.reservation.expiresAtMs - 1;
  assert.equal(settleReservation(before).outcome, "transition");

  const at = settlementBase();
  at.nowMs = at.reservation.expiresAtMs;
  assert.equal(settleReservation(at).outcome, "expired");

  const after = settlementBase();
  after.nowMs = after.reservation.expiresAtMs + 1;
  assert.equal(settleReservation(after).outcome, "expired");
});

test("settlement detects estimate overrun and records it for reconciliation", () => {
  const input = settlementBase();
  input.actual = { costMinor: 101, units: 5, durationSeconds: 61, currency: "EUR" };
  const r = settleReservation(input);
  assert.equal(r.outcome, "transition");
  assert.equal(r.overrun, true);
  assert.equal(r.event.overrun, true);
});

test("settlement rejects cross-tenant scope and unauthorized actors", () => {
  const crossTenant = settlementBase();
  crossTenant.actor.tenantId = "tenant-other";
  assert.equal(settleReservation(crossTenant).outcome, "scope_conflict");
  const wrongRole = settlementBase();
  wrongRole.actor.role = "owner";
  assert.equal(settleReservation(wrongRole).outcome, "unauthorized_or_actual_invalid");
});

test("owner can release but cannot settle consumption", () => {
  const input = settlementBase();
  input.action = "released";
  input.actual = null;
  input.actor = { role: "owner", actorId: "owner-1", tenantId: "tenant-1", userId: "owner-1" };
  assert.equal(settleReservation(input).outcome, "transition");
  const wrongOwner = { ...input, actor: { ...input.actor, userId: "someone-else" } };
  assert.equal(settleReservation(wrongOwner).outcome, "unauthorized");
});

test("expiry is system-only and only after deadline", () => {
  const input = settlementBase();
  input.action = "expired";
  input.actual = null;
  input.actor = { role: "system_expiry", actorId: "cron-1", tenantId: "tenant-1", userId: null };
  assert.equal(settleReservation(input).outcome, "unauthorized_or_not_expired");
  input.nowMs = 2000;
  assert.equal(settleReservation(input).outcome, "transition");
});

test("settlement replay is idempotent and terminal transitions conflict", () => {
  const input = settlementBase();
  const first = settleReservation(input);
  const retry = { ...input, reservation: first.reservation, expectedVersion: 4 };
  assert.equal(settleReservation(retry).outcome, "replay");
  retry.action = "released";
  retry.actual = null;
  assert.equal(settleReservation(retry).outcome, "conflict");
});

test("settlement fails closed on malformed/accessor records and version overflow", () => {
  const malformed = settlementBase();
  malformed.reservation.extra = true;
  assert.equal(settleReservation(malformed).outcome, "invalid");
  const exhausted = settlementBase();
  exhausted.reservation.version = Number.MAX_SAFE_INTEGER;
  exhausted.expectedVersion = Number.MAX_SAFE_INTEGER;
  assert.equal(settleReservation(exhausted).code, "VERSION_EXHAUSTED");
  const accessor = settlementBase();
  Object.defineProperty(accessor.reservation, "ownerId", { enumerable: true, get() { throw new Error("hostile"); } });
  assert.equal(settleReservation(accessor).outcome, "invalid");
});

test("terminal settlement replay remains idempotent when caller retries stale version", () => {
  const input = settlementBase();
  const first = settleReservation(input);
  assert.equal(settleReservation({ ...input, reservation: first.reservation, expectedVersion: 3 }).outcome, "replay");
});

test("consumed replay requires usage-meter role and matching actual payload", () => {
  const input = settlementBase();
  const first = settleReservation(input);
  const unauthorized = { ...input, reservation: first.reservation, expectedVersion: 0, actor: { role: "owner", actorId: "owner-1", tenantId: "tenant-1", userId: "owner-1" } };
  assert.equal(settleReservation(unauthorized).outcome, "unauthorized_or_replay_invalid");
  const changed = { ...input, reservation: first.reservation, expectedVersion: 0, actual: { ...input.actual, costMinor: 81 } };
  assert.equal(settleReservation(changed).outcome, "unauthorized_or_replay_invalid");
});

test("released replay requires owner identity and null actual", () => {
  const input = settlementBase();
  input.action = "released";
  input.actual = null;
  input.actor = { role: "owner", actorId: "owner-1", tenantId: "tenant-1", userId: "owner-1" };
  const first = settleReservation(input);
  assert.equal(first.outcome, "transition");
  const retry = { ...input, reservation: first.reservation, expectedVersion: 0 };
  assert.equal(settleReservation(retry).outcome, "replay");
  retry.actor = { ...input.actor, actorId: "not-owner" };
  assert.equal(settleReservation(retry).outcome, "unauthorized_or_replay_invalid");
  retry.actor = input.actor;
  retry.actual = { costMinor: 0, units: 0, durationSeconds: 0, currency: "EUR" };
  assert.equal(settleReservation(retry).outcome, "unauthorized_or_replay_invalid");
});

test("expired replay requires system expiry role", () => {
  const input = settlementBase();
  input.action = "expired";
  input.actual = null;
  input.nowMs = 2000;
  input.actor = { role: "system_expiry", actorId: "cron-1", tenantId: "tenant-1", userId: null };
  const first = settleReservation(input);
  assert.equal(first.outcome, "transition");
  const retry = { ...input, reservation: first.reservation, expectedVersion: 0 };
  assert.equal(settleReservation(retry).outcome, "replay");
  retry.actor = { role: "owner", actorId: "owner-1", tenantId: "tenant-1", userId: "owner-1" };
  assert.equal(settleReservation(retry).outcome, "unauthorized_or_replay_invalid");
});

test("persisted consumed record rejects actual currency mismatch", () => {
  const input = settlementBase();
  const first = settleReservation(input);
  const malformed = { ...first.reservation, actual: { ...first.reservation.actual, currency: "USD" } };
  assert.equal(settleReservation({ ...input, reservation: malformed, expectedVersion: 0 }).code, "RECORD_ACTUAL_INVALID");
});


test("settlement remains safe when mutable built-in dispatch is poisoned", () => {
  const input = settlementBase();
  const saved = {
    arrayIsArray: Array.isArray, some: Array.prototype.some, includes: Array.prototype.includes,
    every: Array.prototype.every, slice: Array.prototype.slice, trim: String.prototype.trim,
    regexpTest: RegExp.prototype.test, ownKeys: Reflect.ownKeys,
    getPrototypeOf: Object.getPrototypeOf, getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
    hasOwn: Object.hasOwn, isSafeInteger: Number.isSafeInteger
  };
  const poison = () => { throw new Error("POISONED_INTRINSIC_DISPATCH"); };
  let result;
  try {
    Array.isArray = poison; Array.prototype.some = poison; Array.prototype.includes = poison;
    Array.prototype.every = poison; Array.prototype.slice = poison; String.prototype.trim = poison;
    RegExp.prototype.test = poison; Reflect.ownKeys = poison; Object.getPrototypeOf = poison;
    Object.getOwnPropertyDescriptor = poison; Object.hasOwn = poison; Number.isSafeInteger = poison;
    result = settleReservation(input);
  } finally {
    Array.isArray = saved.arrayIsArray; Array.prototype.some = saved.some;
    Array.prototype.includes = saved.includes; Array.prototype.every = saved.every;
    Array.prototype.slice = saved.slice; String.prototype.trim = saved.trim;
    RegExp.prototype.test = saved.regexpTest; Reflect.ownKeys = saved.ownKeys;
    Object.getPrototypeOf = saved.getPrototypeOf;
    Object.getOwnPropertyDescriptor = saved.getOwnPropertyDescriptor;
    Object.hasOwn = saved.hasOwn; Number.isSafeInteger = saved.isSafeInteger;
  }
  assert.equal(result.outcome, "transition");
  assert.equal(result.reservation.status, "consumed");
  assert.equal(result.reservation.version, 4);
});
