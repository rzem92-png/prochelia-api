/**
 * Pure reservation settlement transition. No storage, authorization, billing, or side effects.
 * Trusted integration must CAS the ledger and re-check actor/tenant scope transactionally.
 */
const INPUT = ["reservation", "scope", "actor", "action", "actual", "expectedVersion", "nowMs"];
const RECORD = ["reservationId", "idempotencyKey", "fingerprint", "tenantId", "ownerId", "estimate", "expiresAtMs", "status"];
const SCOPE = ["tenantId", "ownerId"];
const ACTOR = ["role", "actorId", "tenantId", "userId"];
const AMOUNTS = ["costMinor", "units", "durationSeconds", "currency"];
const ID = /^[A-Za-z0-9._:-]{1,128}$/;
const HASH = /^[a-f0-9]{64}$/;
const CUR = /^[A-Z]{3}$/;
function plain(v, keys) {
  try {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) return false;
    const own = Reflect.ownKeys(v);
    return own.length === keys.length && own.every(k => typeof k === "string" && keys.includes(k)) &&
      keys.every(k => { const d = Object.getOwnPropertyDescriptor(v,k); return !!d && Object.hasOwn(d,"value") && d.enumerable; });
  } catch { return false; }
}
const id = v => typeof v === "string" && ID.test(v);
const n = v => Number.isSafeInteger(v) && v >= 0;
const amount = v => plain(v, AMOUNTS) && n(v.costMinor) && n(v.units) && n(v.durationSeconds) && typeof v.currency === "string" && CUR.test(v.currency);
const invalid = code => ({ outcome:"invalid", code });
function unsafe(input) {
  if (!plain(input, INPUT)) return invalid("INPUT_SHAPE");
  const { reservation:r, scope:s, actor:a, action, actual, expectedVersion, nowMs } = input;
  if (!plain(r, RECORD) || !plain(s, SCOPE) || !plain(a, ACTOR)) return invalid("SHAPE_INVALID");
  if (![r.reservationId,r.idempotencyKey,r.tenantId,r.ownerId].every(id) || !HASH.test(r.fingerprint) || !amount(r.estimate) || !n(r.expiresAtMs)) return invalid("RECORD_INVALID");
  if (![s.tenantId,s.ownerId,a.actorId,a.tenantId].every(id) || (a.userId !== null && a.userId !== undefined && !id(a.userId))) return invalid("IDENTITY_INVALID");
  if (!n(r.version) || !n(expectedVersion) || !n(nowMs)) return invalid("VERSION_OR_TIME_INVALID");
  if (s.tenantId !== r.tenantId || s.ownerId !== r.ownerId) return {outcome:"scope_conflict"};
  if (a.tenantId !== s.tenantId) return {outcome:"scope_conflict"};
  if (r.version !== expectedVersion) return {outcome:"version_conflict", expectedVersion, actualVersion:r.version};
  const terminal = ["consumed","released","expired"];
  if (terminal.includes(r.status)) {
    if (action === r.status && (r.status !== "consumed" || amount(actual))) {
      if (r.status === "consumed" && !same(actual, r.actual)) return {outcome:"conflict", code:"SETTLEMENT_MISMATCH"};
      return {outcome:"replay", status:r.status, reservationId:r.reservationId, version:r.version};
    }
    return {outcome:"conflict", code:"TERMINAL_STATE"};
  }
  if (r.status !== "reserved") return invalid("STATUS_INVALID");
  if (!["consumed","released","expired"].includes(action)) return invalid("ACTION_INVALID");
  if (action === "consumed") {
    if (a.role !== "usage_meter" || !amount(actual) || actual.currency !== r.estimate.currency) return {outcome:"unauthorized_or_actual_invalid"};
  } else if (action === "released") {
    if (a.role !== "owner" || a.userId !== s.ownerId) return {outcome:"unauthorized"};
    if (actual !== null) return invalid("RELEASE_ACTUAL_MUST_BE_NULL");
  } else {
    if (a.role !== "system_expiry" || nowMs < r.expiresAtMs) return {outcome:"unauthorized_or_not_expired"};
    if (actual !== null) return invalid("EXPIRY_ACTUAL_MUST_BE_NULL");
  }
  if (r.version === Number.MAX_SAFE_INTEGER) return invalid("VERSION_EXHAUSTED");
  const next = { ...r, status:action, version:r.version+1 };
  if (action === "consumed") next.actual = { ...actual };
  const overrun = action === "consumed" && (actual.costMinor > r.estimate.costMinor || actual.units > r.estimate.units || actual.durationSeconds > r.estimate.durationSeconds);
  return { outcome:"transition", reservation:next, event:{ type:action, reservationId:r.reservationId, tenantId:r.tenantId, ownerId:r.ownerId, from:"reserved", to:action, version:next.version, overrun }, overrun };
}
function same(a,b) { return a && b && AMOUNTS.every(k => a[k] === b[k]); }
export function settleReservation(input) {
  try { return unsafe(input); } catch { return invalid("UNSAFE_INPUT"); }
}
