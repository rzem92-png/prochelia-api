const ROOT_KEYS = ["estimate", "limits", "usage"];
const ESTIMATE_KEYS = ["costMinor", "units", "durationSeconds", "currency"];
const LIMIT_KEYS = ["maxCostMinor", "maxUnits", "maxDurationSeconds", "currency"];
const USAGE_KEYS = ["costMinor", "units", "durationSeconds"];
const DIMENSIONS = [
  ["costMinor", "maxCostMinor", "COST_CAP_EXCEEDED"],
  ["units", "maxUnits", "UNIT_CAP_EXCEEDED"],
  ["durationSeconds", "maxDurationSeconds", "DURATION_CAP_EXCEEDED"]
];

function readExact(value, allowedKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const output = Object.create(null);
    const keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key !== "string" || !allowedKeys.includes(key))) return null;
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable) return null;
      output[key] = descriptor.value;
    }
    if (Object.keys(output).length !== allowedKeys.length || allowedKeys.some(key => !Object.hasOwn(output, key))) return null;
    return output;
  } catch { return null; }
}

function nonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function currency(value) {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}

export function evaluateQuota(input) {
  const root = readExact(input, ROOT_KEYS);
  if (!root) return { outcome: "invalid", errors: ["INVALID_INPUT_SHAPE"] };
  const estimate = readExact(root.estimate, ESTIMATE_KEYS);
  if (!estimate) return { outcome: "invalid", errors: ["INVALID_ESTIMATE_SHAPE"] };
  const limits = readExact(root.limits, LIMIT_KEYS);
  if (!limits) return { outcome: "invalid", errors: ["INVALID_LIMITS_SHAPE"] };
  const usage = readExact(root.usage, USAGE_KEYS);
  if (!usage) return { outcome: "invalid", errors: ["INVALID_USAGE_SHAPE"] };
  if (!currency(estimate.currency) || !currency(limits.currency)) return { outcome: "invalid", errors: ["INVALID_CURRENCY"] };
  if (estimate.currency !== limits.currency) return { outcome: "invalid", errors: ["CURRENCY_MISMATCH"] };
  for (const key of ["costMinor", "units", "durationSeconds"]) {
    if (!nonNegativeSafeInteger(estimate[key])) return { outcome: "invalid", errors: ["INVALID_ESTIMATE_VALUE"] };
    if (!nonNegativeSafeInteger(usage[key])) return { outcome: "invalid", errors: ["INVALID_USAGE_VALUE"] };
  }
  for (const key of ["maxCostMinor", "maxUnits", "maxDurationSeconds"]) {
    if (!nonNegativeSafeInteger(limits[key])) return { outcome: "invalid", errors: ["INVALID_LIMIT_VALUE"] };
  }
  const totals = {};
  const remaining = {};
  const reasons = [];
  for (const [estimateKey, limitKey, reason] of DIMENSIONS) {
    const total = usage[estimateKey] + estimate[estimateKey];
    if (!Number.isSafeInteger(total)) return { outcome: "invalid", errors: ["TOTAL_OVERFLOW"] };
    totals[estimateKey] = total;
    remaining[estimateKey] = limits[limitKey] - total;
    if (total > limits[limitKey]) reasons.push(reason);
  }
  return {
    outcome: reasons.length ? "blocked" : "allowed",
    reasons,
    totals,
    remaining
  };
}
