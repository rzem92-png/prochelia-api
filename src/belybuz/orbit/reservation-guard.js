const FINGERPRINT = /^[a-f0-9]{64}$/i;
const DIMENSIONS = ["costMinor", "units", "durationSeconds"];
const LIMIT_KEYS = ["maxCostMinor", "maxUnits", "maxDurationSeconds", "currency"];
const ESTIMATE_KEYS = ["costMinor", "units", "durationSeconds", "currency"];
const RESERVATION_KEYS = ["reservationId", "idempotencyKey", "fingerprint", "tenantId", "ownerId", "estimate", "expiresAtMs", "status"];
const MAX_RESERVATIONS = 1000;

function readRecord(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const own = Reflect.ownKeys(value);
    if (own.some(key => typeof key !== "string" || !keys.includes(key))) return null;
    const output = Object.create(null);
    for (const key of own) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return null;
      output[key] = d.value;
    }
    if (own.length !== keys.length || keys.some(key => !Object.hasOwn(output, key))) return null;
    return output;
  } catch { return null; }
}

function readArray(value, max) {
  if (!Array.isArray(value)) return null;
  try {
    if (Object.getPrototypeOf(value) !== Array.prototype) return null;
    const observedLength = value.length;
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (observedLength !== length) return null;
    if (!Number.isSafeInteger(length) || length < 0 || length > max) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== length + 1) return null;
    const values = [];
    for (let i = 0; i < length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return null;
      values.push(d.value);
    }
    return values;
  } catch { return null; }
}

const validId = value => typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value && !/[\u0000-\u0020\u007f]/.test(value);
const validInt = value => Number.isSafeInteger(value) && value >= 0;
const validCurrency = value => typeof value === "string" && /^[A-Z]{3}$/.test(value);
const estimateEqual = (a, b) => ESTIMATE_KEYS.every(key => a[key] === b[key]);
const invalid = (codes = ["UNSAFE_INPUT"]) => ({ outcome: "invalid", codes });

export function evaluateReservation(input) {
  const root = readRecord(input, ["scope", "candidate", "policy", "usage", "ledger", "expectedVersion", "nowMs"]);
  if (!root) return { outcome: "invalid", codes: ["INPUT_SHAPE"] };
  const scope = readRecord(root.scope, ["tenantId", "ownerId"]);
  const candidate = readRecord(root.candidate, ["reservationId", "idempotencyKey", "fingerprint", "estimate", "expiresAtMs"]);
  const policy = readRecord(root.policy, ["limits"]);
  const limits = policy && readRecord(policy.limits, LIMIT_KEYS);
  const usage = readRecord(root.usage, DIMENSIONS);
  const ledger = readRecord(root.ledger, ["version", "reservations"]);
  const reservations = ledger && readArray(ledger.reservations, MAX_RESERVATIONS);
  const estimate = candidate && readRecord(candidate.estimate, ESTIMATE_KEYS);
  if (!scope || !candidate || !limits || !usage || !ledger || !reservations || !estimate) return invalid();
  const codes = [];
  if (!validId(scope.tenantId) || !validId(scope.ownerId)) codes.push("INVALID_SCOPE");
  if (!validId(candidate.reservationId)) codes.push("INVALID_RESERVATION_ID");
  if (!validId(candidate.idempotencyKey)) codes.push("INVALID_IDEMPOTENCY_KEY");
  if (typeof candidate.fingerprint !== "string" || !FINGERPRINT.test(candidate.fingerprint)) codes.push("INVALID_FINGERPRINT");
  if (!validInt(candidate.expiresAtMs) || !validInt(root.nowMs) || candidate.expiresAtMs <= root.nowMs) codes.push("INVALID_EXPIRY");
  if (!Number.isSafeInteger(ledger.version) || ledger.version < 0 ||
      !Number.isSafeInteger(root.expectedVersion) || root.expectedVersion < 0) codes.push("INVALID_LEDGER_VERSION");
  for (const key of DIMENSIONS) {
    if (!validInt(estimate[key]) || !validInt(usage[key])) codes.push("INVALID_NUMERIC_VALUE");
  }
  for (const key of ["maxCostMinor", "maxUnits", "maxDurationSeconds"]) if (!validInt(limits[key])) codes.push("INVALID_POLICY_LIMIT");
  if (!validCurrency(estimate.currency) || !validCurrency(limits.currency) || estimate.currency !== limits.currency) codes.push("CURRENCY_MISMATCH");
  if (codes.length) return invalid([...new Set(codes)]);
  if (ledger.version !== root.expectedVersion) return { outcome: "version_conflict", expectedVersion: root.expectedVersion, actualVersion: ledger.version };

  const parsed = [];
  const seenIds = new Set();
  const seenKeys = new Set();
  for (const raw of reservations) {
    const record = readRecord(raw, RESERVATION_KEYS);
    if (!record || !validId(record.reservationId) || !validId(record.idempotencyKey) ||
        !validId(record.tenantId) || !validId(record.ownerId) ||
        typeof record.fingerprint !== "string" || !FINGERPRINT.test(record.fingerprint) ||
        !validInt(record.expiresAtMs) || !["reserved", "consumed", "released", "expired"].includes(record.status)) return invalid();
    const itemEstimate = readRecord(record.estimate, ESTIMATE_KEYS);
    if (!itemEstimate || DIMENSIONS.some(key => !validInt(itemEstimate[key])) || !validCurrency(itemEstimate.currency)) return invalid();
    const idKey = record.tenantId + "\u0000" + record.ownerId + "\u0000" + record.reservationId;
    const idemKey = record.tenantId + "\u0000" + record.ownerId + "\u0000" + record.idempotencyKey;
    if (seenIds.has(idKey) || seenKeys.has(idemKey)) return invalid(["DUPLICATE_LEDGER_IDENTIFIER"]);
    seenIds.add(idKey); seenKeys.add(idemKey);
    parsed.push({ ...record, estimate: itemEstimate });
  }

  const sameKey = parsed.find(item => item.tenantId === scope.tenantId && item.ownerId === scope.ownerId && item.idempotencyKey === candidate.idempotencyKey);
  if (sameKey) {
    if (sameKey.fingerprint !== candidate.fingerprint || !estimateEqual(sameKey.estimate, estimate)) {
      return { outcome: "conflict", code: "IDEMPOTENCY_CONTENT_MISMATCH" };
    }
    const replayStatus = sameKey.status === "reserved" && sameKey.expiresAtMs <= root.nowMs ? "expired" : sameKey.status;
    return { outcome: "replay", reservationId: sameKey.reservationId, status: replayStatus };
  }

  const idCollision = parsed.find(item => item.reservationId === candidate.reservationId);
  if (idCollision) {
    if (idCollision.tenantId !== scope.tenantId || idCollision.ownerId !== scope.ownerId) {
      return { outcome: "scope_conflict", code: "RESERVATION_ID_SCOPE_MISMATCH" };
    }
    return { outcome: "conflict", code: "RESERVATION_ID_COLLISION" };
  }

  let reserved = { costMinor: 0, units: 0, durationSeconds: 0 };
  for (const item of parsed) {
    if (item.tenantId !== scope.tenantId || item.ownerId !== scope.ownerId) continue;
    if (item.status !== "reserved" || item.expiresAtMs <= root.nowMs) continue;
    if (item.estimate.currency !== limits.currency) return invalid(["CURRENCY_MISMATCH"]);
    for (const key of DIMENSIONS) {
      reserved[key] += item.estimate[key];
      if (!Number.isSafeInteger(reserved[key])) return invalid(["TOTAL_OVERFLOW"]);
    }
  }

  const totals = {}, remaining = {}, reasons = [];
  const limitByKey = { costMinor: limits.maxCostMinor, units: limits.maxUnits, durationSeconds: limits.maxDurationSeconds };
  for (const key of DIMENSIONS) {
    const total = usage[key] + reserved[key] + estimate[key];
    if (!Number.isSafeInteger(total)) return invalid(["TOTAL_OVERFLOW"]);
    totals[key] = total;
    remaining[key] = limitByKey[key] - total;
    if (total > limitByKey[key]) reasons.push(key === "costMinor" ? "COST_CAP_EXCEEDED" : key === "units" ? "UNIT_CAP_EXCEEDED" : "DURATION_CAP_EXCEEDED");
  }
  return {
    outcome: reasons.length ? "blocked" : "eligible",
    ...(reasons.length ? { reasons } : {}),
    reserved,
    totals,
    remaining
  };
}
