/**
 * Pure ORBIT quota preflight. This is a decision helper only:
 * it does not reserve budgets, meter actual usage, authorize execution,
 * charge money, or provide concurrency guarantees.
 */
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const INPUT_KEYS = ["estimate", "limits", "usage"];
const ESTIMATE_KEYS = ["costMinor", "units", "durationSeconds", "currency"];
const LIMIT_KEYS = ["maxCostMinor", "maxUnits", "maxDurationSeconds", "currency"];
const USAGE_KEYS = ["costMinor", "units", "durationSeconds"];

function exactDataRecord(value, keys) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.length !== keys.length || ownKeys.some((key) => typeof key !== "string" || !keys.includes(key))) return false;
    return keys.every((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return Boolean(descriptor && Object.hasOwn(descriptor, "value") && descriptor.enumerable);
    });
  } catch {
    return false;
  }
}

function nonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validCurrency(value) {
  return typeof value === "string" && CURRENCY_PATTERN.test(value);
}

function invalid(errors) {
  return { outcome: "invalid", errors: [...new Set(errors)] };
}

/**
 * Input shape:
 * { estimate: {costMinor, units, durationSeconds, currency},
 *   limits: {maxCostMinor, maxUnits, maxDurationSeconds, currency},
 *   usage: {costMinor, units, durationSeconds} }
 * Values are integer minor currency units, countable units and seconds.
 */
export function evaluateQuota(input) {
  const errors = [];
  if (!exactDataRecord(input, INPUT_KEYS)) return invalid(["INVALID_INPUT_SHAPE"]);
  if (!exactDataRecord(input.estimate, ESTIMATE_KEYS)) errors.push("INVALID_ESTIMATE_SHAPE");
  if (!exactDataRecord(input.limits, LIMIT_KEYS)) errors.push("INVALID_LIMITS_SHAPE");
  if (!exactDataRecord(input.usage, USAGE_KEYS)) errors.push("INVALID_USAGE_SHAPE");
  if (errors.length) return invalid(errors);

  const estimate = input.estimate;
  const limits = input.limits;
  const usage = input.usage;

  for (const field of ["costMinor", "units", "durationSeconds"]) {
    if (!nonNegativeSafeInteger(estimate[field])) errors.push("INVALID_ESTIMATE_" + field.toUpperCase());
    if (!nonNegativeSafeInteger(usage[field])) errors.push("INVALID_USAGE_" + field.toUpperCase());
  }
  for (const field of ["maxCostMinor", "maxUnits", "maxDurationSeconds"]) {
    if (!nonNegativeSafeInteger(limits[field])) errors.push("INVALID_LIMIT_" + field.toUpperCase());
  }
  if (!validCurrency(estimate.currency) || !validCurrency(limits.currency)) errors.push("INVALID_CURRENCY");
  else if (estimate.currency !== limits.currency) errors.push("CURRENCY_MISMATCH");
  if (errors.length) return invalid(errors);

  const totals = {
    costMinor: usage.costMinor + estimate.costMinor,
    units: usage.units + estimate.units,
    durationSeconds: usage.durationSeconds + estimate.durationSeconds,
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
    outcome: reasons.length ? "blocked" : "allowed",
    reasons,
    currency: limits.currency,
    totals: Object.freeze(totals),
    remaining: Object.freeze(remaining),
  };
}
