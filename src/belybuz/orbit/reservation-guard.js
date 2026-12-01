/**
 * Pure ORBIT reservation preflight.
 * It only evaluates a candidate against a snapshot. It does NOT reserve,
 * persist, authorize, meter, execute or guarantee race-free budget limits.
 */
const INPUT_KEYS = ["scope", "candidate", "policy", "usage", "ledger", "expectedVersion", "nowMs"];
const SCOPE_KEYS = ["tenantId", "ownerId"];
const CANDIDATE_KEYS = ["reservationId", "idempotencyKey", "fingerprint", "estimate", "expiresAtMs"];
const ESTIMATE_KEYS = ["costMinor", "units", "durationSeconds", "currency"];
const POLICY_KEYS = ["limits"];
const LIMIT_KEYS = ["maxCostMinor", "maxUnits", "maxDurationSeconds", "currency"];
const USAGE_KEYS = ["costMinor", "units", "durationSeconds"];
const LEDGER_KEYS = ["version", "reservations"];
const RECORD_KEYS = ["reservationId", "idempotencyKey", "fingerprint", "tenantId", "ownerId", "estimate", "expiresAtMs", "status"];
const STATUS = new Set(["reserved", "consumed", "released", "expired"]);
const CURRENCY = /^[A-Z]{3}$/;
const IDENTIFIER = /^[A-Za-z0-9._:-]{1,128}$/;
const FINGERPRINT = /^[a-f0-9]{64}$/;
const MAX_RECORDS = 1000;

function exactRecord(value, keys) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.length !== keys.length || ownKeys.some((key) => typeof key !== "string" || !keys.includes(key))) return false;
    return keys.every((key) => {
      const d = Object.getOwnPropertyDescriptor(value, key);
      return Boolean(d && Object.hasOwn(d, "value") && d.enumerable);
    });
  } catch {
    return false;
  }
}
function safeId(v) { return typeof v === "string" && IDENTIFIER.test(v); }
function safeInt(v) { return Number.isSafeInteger(v) && v >= 0; }
function validCurrency(v) { return typeof v === "string" && CURRENCY.test(v); }
function invalid(codes) { return { outcome: "invalid", codes: [...new Set(codes)] }; }
function validateEstimate(v, prefix, codes) {
  if (!exactRecord(v, ESTIMATE_KEYS)) { codes.push(prefix + "_SHAPE"); return false; }
  for (const k of ["costMinor", "units", "durationSeconds"]) if (!safeInt(v[k])) codes.push(prefix + "_" + k.toUpperCase());
  if (!validCurrency(v.currency)) codes.push(prefix + "_CURRENCY");
  return codes.length === 0;
}
function sameEstimate(a, b) {
  return a.costMinor === b.costMinor && a.units === b.units && a.durationSeconds === b.durationSeconds && a.currency === b.currency;
}

/**
 * Input schema:
 * {scope:{tenantId,ownerId},
 *  candidate:{reservationId,idempotencyKey,fingerprint,estimate,expiresAtMs},
 *  policy:{limits:{maxCostMinor,maxUnits,maxDurationSeconds,currency}},
 *  usage:{costMinor,units,durationSeconds},
 *  ledger:{version,reservations:[records...]},
 *  expectedVersion, nowMs}
 *
 * Records are snapshot data. Only status=reserved with expiresAtMs>nowMs
 * counts against caps. Replays never create a second reservation.
 */
function evaluateReservationUnsafe(input) {
  const codes = [];
  if (!exactRecord(input, INPUT_KEYS)) return invalid(["INPUT_SHAPE"]);
  if (!exactRecord(input.scope, SCOPE_KEYS)) codes.push("SCOPE_SHAPE");
  if (!exactRecord(input.candidate, CANDIDATE_KEYS)) codes.push("CANDIDATE_SHAPE");
  if (!exactRecord(input.policy, POLICY_KEYS) || !exactRecord(input.policy?.limits, LIMIT_KEYS)) codes.push("POLICY_SHAPE");
  if (!exactRecord(input.usage, USAGE_KEYS)) codes.push("USAGE_SHAPE");
  if (!exactRecord(input.ledger, LEDGER_KEYS)) codes.push("LEDGER_SHAPE");
  if (codes.length) return invalid(codes);

  const { scope, candidate, policy, usage, ledger, expectedVersion, nowMs } = input;
  if (!safeId(scope.tenantId)) codes.push("INVALID_TENANT_ID");
  if (!safeId(scope.ownerId)) codes.push("INVALID_OWNER_ID");
  if (!safeId(candidate.reservationId)) codes.push("INVALID_RESERVATION_ID");
  if (!safeId(candidate.idempotencyKey)) codes.push("INVALID_IDEMPOTENCY_KEY");
  if (typeof candidate.fingerprint !== "string" || !FINGERPRINT.test(candidate.fingerprint)) codes.push("INVALID_FINGERPRINT");
  if (!safeInt(candidate.expiresAtMs) || !safeInt(nowMs) || candidate.expiresAtMs <= nowMs) codes.push("INVALID_EXPIRY");
  validateEstimate(candidate.estimate, "CANDIDATE_ESTIMATE", codes);
  const limits = policy.limits;
  for (const k of ["maxCostMinor", "maxUnits", "maxDurationSeconds"]) if (!safeInt(limits[k])) codes.push("INVALID_LIMIT_" + k.toUpperCase());
  if (!validCurrency(limits.currency)) codes.push("INVALID_LIMIT_CURRENCY");
  for (const k of ["costMinor", "units", "durationSeconds"]) if (!safeInt(usage[k])) codes.push("INVALID_USAGE_" + k.toUpperCase());
  if (!safeInt(ledger.version) || !safeInt(expectedVersion)) codes.push("INVALID_LEDGER_VERSION");
  if (!Array.isArray(ledger.reservations) || ledger.reservations.length > MAX_RECORDS) codes.push("INVALID_LEDGER_RESERVATIONS");
  if (candidate.estimate?.currency !== limits.currency) codes.push("CURRENCY_MISMATCH");
  if (codes.length) return invalid(codes);

  const seenIds = new Set();
  const seenKeys = new Set();
  const records = [];
  for (const record of ledger.reservations) {
    if (!exactRecord(record, RECORD_KEYS)) return invalid(["MALFORMED_LEDGER_RECORD"]);
    if (!safeId(record.reservationId) || !safeId(record.idempotencyKey) || !safeId(record.tenantId) || !safeId(record.ownerId)) return invalid(["MALFORMED_LEDGER_IDENTIFIER"]);
    if (typeof record.fingerprint !== "string" || !FINGERPRINT.test(record.fingerprint)) return invalid(["MALFORMED_LEDGER_FINGERPRINT"]);
    if (!STATUS.has(record.status) || !safeInt(record.expiresAtMs)) return invalid(["MALFORMED_LEDGER_STATUS_OR_EXPIRY"]);
    const recordCodes = [];
    validateEstimate(record.estimate, "LEDGER_ESTIMATE", recordCodes);
    if (recordCodes.length) return invalid(["MALFORMED_LEDGER_ESTIMATE"]);
    if (seenIds.has(record.reservationId)) return invalid(["DUPLICATE_LEDGER_RESERVATION_ID"]);
    const composite = record.tenantId + "\u0000" + record.ownerId + "\u0000" + record.idempotencyKey;
    if (seenKeys.has(composite)) return invalid(["DUPLICATE_LEDGER_IDEMPOTENCY_KEY"]);
    seenIds.add(record.reservationId);
    seenKeys.add(composite);
    records.push(record);
  }

  // Check global reservation ID collision before replay resolution.
  if (records.some((r) => r.reservationId === candidate.reservationId && (r.tenantId !== scope.tenantId || r.ownerId !== scope.ownerId || r.idempotencyKey !== candidate.idempotencyKey))) {
    return { outcome: "conflict", code: "RESERVATION_ID_COLLISION" };
  }
  const keyMatches = records.filter((r) => r.idempotencyKey === candidate.idempotencyKey);
  const foreign = keyMatches.find((r) => r.tenantId !== scope.tenantId || r.ownerId !== scope.ownerId);
  if (foreign) return { outcome: "scope_conflict", code: "IDEMPOTENCY_KEY_SCOPE_MISMATCH" };
  const existing = keyMatches.find((r) => r.tenantId === scope.tenantId && r.ownerId === scope.ownerId);
  if (existing) {
    if (existing.fingerprint !== candidate.fingerprint || !sameEstimate(existing.estimate, candidate.estimate)) return { outcome: "conflict", code: "IDEMPOTENCY_CONTENT_MISMATCH" };
    const effectiveStatus = existing.status === "reserved" && existing.expiresAtMs <= nowMs ? "expired" : existing.status;
    return { outcome: "replay", reservationId: existing.reservationId, status: effectiveStatus, expiresAtMs: existing.expiresAtMs };
  }
  if (records.some((r) => r.reservationId === candidate.reservationId)) return { outcome: "conflict", code: "RESERVATION_ID_COLLISION" };
  if (ledger.version !== expectedVersion) return { outcome: "version_conflict", expectedVersion, actualVersion: ledger.version };

  const reserved = { costMinor: 0, units: 0, durationSeconds: 0 };
  for (const record of records) {
    if (record.status !== "reserved" || record.expiresAtMs <= nowMs) continue;
    if (record.tenantId !== scope.tenantId || record.ownerId !== scope.ownerId) continue;
    if (record.estimate.currency !== limits.currency) return invalid(["LEDGER_CURRENCY_MISMATCH"]);
    reserved.costMinor += record.estimate.costMinor;
    reserved.units += record.estimate.units;
    reserved.durationSeconds += record.estimate.durationSeconds;
  }
  const totals = {
    costMinor: usage.costMinor + reserved.costMinor + candidate.estimate.costMinor,
    units: usage.units + reserved.units + candidate.estimate.units,
    durationSeconds: usage.durationSeconds + reserved.durationSeconds + candidate.estimate.durationSeconds,
  };
  if (!Object.values(totals).every(Number.isSafeInteger)) return invalid(["TOTAL_OVERFLOW"]);
  const remaining = {
    costMinor: limits.maxCostMinor - totals.costMinor,
    units: limits.maxUnits - totals.units,
    durationSeconds: limits.maxDurationSeconds - totals.durationSeconds,
  };
  const reasons = [];
  if (remaining.costMinor < 0) reasons.push("COST_CAP_EXCEEDED");
  if (remaining.units < 0) reasons.push("UNIT_CAP_EXCEEDED");
  if (remaining.durationSeconds < 0) reasons.push("DURATION_CAP_EXCEEDED");
  return {
    outcome: reasons.length ? "blocked" : "eligible",
    reasons,
    ledgerVersion: ledger.version,
    expectedVersion,
    currency: limits.currency,
    reserved: Object.freeze(reserved),
    totals: Object.freeze(totals),
    remaining: Object.freeze(remaining),
  };
}


export function evaluateReservation(input) {
  try {
    return evaluateReservationUnsafe(input);
  } catch {
    return invalid(["UNSAFE_INPUT"]);
  }
}
