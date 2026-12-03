const BASE_RESERVATION_KEYS = ["reservationId", "idempotencyKey", "fingerprint", "tenantId", "ownerId", "estimate", "expiresAtMs", "status", "version"];
const ACTUAL_KEYS = ["costMinor", "units", "durationSeconds", "currency"];
const FINGERPRINT = /^[a-f0-9]{64}$/i;
const validId = value => typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value && !/[\u0000-\u0020\u007f]/.test(value);
const validInt = value => Number.isSafeInteger(value) && value >= 0;
const validCurrency = value => typeof value === "string" && /^[A-Z]{3}$/.test(value);

function readRecord(value, allowed, required = allowed) {
  if (!value || typeof value !== "object" || apply(arrayIsArray, Array, [value])) return null;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const keys = Reflect.ownKeys(value);
    for (let i = 0; i < keys.length; i++) {\n      const key = keys[i];\n      if (typeof key !== "string") return null;\n      let permitted = false;\n      for (let j = 0; j < allowed.length; j++) if (allowed[j] === key) { permitted = true; break; }\n      if (!permitted) return null;\n    }
    const out = Object.create(null);
    for (const key of keys) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !hasOwn(d, "value") || !d.enumerable) return null;
      out[key] = d.value;
    }
    for (let i = 0; i < required.length; i++) if (!hasOwn(out, required[i])) return null;
    return out;
  } catch { return null; }
}

function validAmounts(value, currency) {
  const item = readRecord(value, ACTUAL_KEYS);
  return item && ACTUAL_KEYS.every(key => Object.hasOwn(item, key)) &&
    validInt(item.costMinor) && validInt(item.units) && validInt(item.durationSeconds) &&
    validCurrency(item.currency) && item.currency === currency ? { costMinor: item.costMinor, units: item.units, durationSeconds: item.durationSeconds, currency: item.currency } : null;
}

function sameAmounts(a, b) {
  if (!a || !b) return false;\n  for (let i = 0; i < ACTUAL_KEYS.length; i++) if (a[ACTUAL_KEYS[i]] !== b[ACTUAL_KEYS[i]]) return false;\n  return true;
}

function actorShape(actor) {
  return readRecord(actor, ["role", "actorId", "tenantId", "userId"]);
}

export function settleReservation(input) {
  const root = readRecord(input, ["reservation", "scope", "actor", "action", "actual", "expectedVersion", "nowMs"]);
  if (!root || !Object.hasOwn(root, "reservation") || !Object.hasOwn(root, "scope") ||
      !Object.hasOwn(root, "actor") || !Object.hasOwn(root, "action") ||
      !Object.hasOwn(root, "expectedVersion") || !Object.hasOwn(root, "nowMs")) {
    return { outcome: "invalid", code: "INPUT_SHAPE" };
  }
  const reservation = readRecord(root.reservation, [...BASE_RESERVATION_KEYS, "actual"], BASE_RESERVATION_KEYS);
  const scope = readRecord(root.scope, ["tenantId", "ownerId"]);
  const actor = actorShape(root.actor);
  if (!reservation || !scope || !actor) return { outcome: "invalid", code: "RECORD_SHAPE_INVALID" };
  const estimate = readRecord(reservation.estimate, ACTUAL_KEYS);
  if (!estimate || !validId(reservation.reservationId) || !validId(reservation.idempotencyKey) ||
      !validId(reservation.tenantId) || !validId(reservation.ownerId) ||
      typeof reservation.fingerprint !== "string" || !apply(regexpTest, FINGERPRINT, [reservation.fingerprint]) ||
      !validInt(reservation.expiresAtMs) || !validInt(reservation.version) ||
      !(reservation.status === "reserved" || reservation.status === "consumed" || reservation.status === "released" || reservation.status === "expired") ||
      !validInt(estimate.costMinor) || !validInt(estimate.units) || !validInt(estimate.durationSeconds) ||
      !validCurrency(estimate.currency)) return { outcome: "invalid", code: "RECORD_INVALID" };
  if (!validId(scope.tenantId) || !validId(scope.ownerId) || !validId(actor.actorId) ||
      !validId(actor.tenantId) || typeof actor.role !== "string" ||
      !(actor.userId === null || validId(actor.userId)) ||
      !validInt(root.expectedVersion) || !validInt(root.nowMs)) return { outcome: "invalid", code: "INPUT_INVALID" };
  if (scope.tenantId !== reservation.tenantId || scope.ownerId !== reservation.ownerId ||
      actor.tenantId !== reservation.tenantId) return { outcome: "scope_conflict" };

  const action = root.action;
  if (!(action === "consumed" || action === "released" || action === "expired")) return { outcome: "invalid", code: "ACTION_INVALID" };
  const actual = root.actual === null ? null : validAmounts(root.actual, estimate.currency);
  if (root.actual !== null && !actual) {
    if (reservation.status === "consumed" && reservation.actual && reservation.actual.currency !== estimate.currency) return { outcome: "invalid", code: "RECORD_ACTUAL_INVALID" };
    if (action === "consumed") return { outcome: "unauthorized_or_actual_invalid" };
  }

  if (reservation.status === "consumed" && Object.hasOwn(reservation, "actual") && !validAmounts(reservation.actual, estimate.currency)) return { outcome: "invalid", code: "RECORD_ACTUAL_INVALID" };
  if (reservation.status !== "consumed" && Object.hasOwn(reservation, "actual")) return { outcome: "invalid", code: "RECORD_ACTUAL_INVALID" };

  if (reservation.status !== "reserved") {
    const expectedStatus = action;
    if (reservation.status !== expectedStatus) return { outcome: "conflict" };
    if (action === "consumed") {
      const storedActual = validAmounts(reservation.actual, estimate.currency);
      if (actor.role !== "usage_meter" || actor.userId !== null || !actual || !storedActual || !sameAmounts(actual, storedActual)) return { outcome: "unauthorized_or_replay_invalid" };
    } else if (action === "released") {
      if (actor.role !== "owner" || actor.actorId !== reservation.ownerId || actor.userId !== reservation.ownerId || root.actual !== null) return { outcome: "unauthorized_or_replay_invalid" };
    } else if (actor.role !== "system_expiry" || actor.userId !== null || root.actual !== null) {
      return { outcome: "unauthorized_or_replay_invalid" };
    }
    return { outcome: "replay", reservation: { ...reservation, estimate, ...(reservation.actual ? { actual: validAmounts(reservation.actual, estimate.currency) } : {}) } };
  }

  if (root.expectedVersion !== reservation.version) return { outcome: "version_conflict", expectedVersion: root.expectedVersion, actualVersion: reservation.version };
  if (reservation.version >= Number.MAX_SAFE_INTEGER) return { outcome: "invalid", code: "VERSION_EXHAUSTED" };

  if (action === "consumed") {
    // Consumption must win strictly before expiry; otherwise the expiry worker
    // would determine validity merely by scheduling order.
    if (root.nowMs >= reservation.expiresAtMs) return { outcome: "expired" };
    if (actor.role !== "usage_meter" || actor.userId !== null || !actual) return { outcome: "unauthorized_or_actual_invalid" };
  } else if (action === "released") {
    if (actor.role !== "owner" || actor.actorId !== reservation.ownerId || actor.userId !== reservation.ownerId) return { outcome: "unauthorized" };
    if (root.actual !== null) return { outcome: "unauthorized_or_actual_invalid" };
  } else {
    if (actor.role !== "system_expiry" || actor.userId !== null) return { outcome: "unauthorized_or_not_expired" };
    if (root.actual !== null || root.nowMs < reservation.expiresAtMs) return { outcome: "unauthorized_or_not_expired" };
  }

  let overrun = false;\n  if (action === "consumed") for (let i = 0; i < 3; i++) if (actual[ACTUAL_KEYS[i]] > estimate[ACTUAL_KEYS[i]]) overrun = true;
  const next = {
    ...reservation,
    estimate,
    status: action,
    version: reservation.version + 1,
    ...(action === "consumed" ? { actual } : {})
  };
  const event = {
    reservationId: reservation.reservationId,
    tenantId: reservation.tenantId,
    ownerId: reservation.ownerId,
    from: "reserved",
    to: action,
    version: next.version,
    overrun
  };
  return { outcome: "transition", reservation: next, event, overrun };
}
