/**
 * Nexus Supra policy core — deterministic safety boundary, not an AI model.
 *
 * This module intentionally performs no I/O and has no executor. It accepts
 * only registered read-only analysis tools, enforces an authenticated
 * tenant-scoped service context, and returns bounded decisions.
 * Model output must never be treated as authorization evidence.
 */

const MAX_SIGNALS = 50;
const MAX_SIGNAL_COUNT = 1_000_000;
const SEVERITY_WEIGHT = Object.freeze({
  info: 0,
  low: 1,
  medium: 3,
  high: 7,
  critical: 12
});

const SIGNAL_CODES = new Set([
  "AUTH_FAILURE_BURST",
  "CROSS_TENANT_ACCESS",
  "UNEXPECTED_EGRESS",
  "RATE_LIMIT_SPIKE",
  "PRIVILEGE_CHANGE",
  "AUDIT_GAP"
]);

const CONTEXT_KEYS = [
  "authenticated", "active", "serviceIdentity", "actorId",
  "tenantId", "requestedTenantId", "role"
];
const SIGNAL_KEYS = ["code", "severity", "count"];

const TOOL_REGISTRY = Object.freeze({
  "security.posture.snapshot": Object.freeze({
    version: 1,
    mode: "read_only",
    roles: Object.freeze(["admin", "gerante"]),
    inputKeys: Object.freeze([])
  }),
  "security.threat.evaluate": Object.freeze({
    version: 1,
    mode: "read_only",
    roles: Object.freeze(["admin", "gerante"]),
    inputKeys: Object.freeze(["signals"])
  })
});

/**
 * Copy a plain record from own enumerable data properties only.
 * Reflection traps, accessors, symbols, unexpected keys and exotic prototypes
 * are rejected. No property getter is ever invoked.
 */
function snapshotRecord(value, allowedKeys) {
  try {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string" || !allowedKeys.includes(key))) return null;

    const snapshot = Object.create(null);
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) return null;
      snapshot[key] = descriptor.value;
    }
    return snapshot;
  } catch {
    // Hostile proxies and revoked proxies are untrusted input, not fatal errors.
    return null;
  }
}

/** Copy a dense array without invoking indexed getters or proxy traps unsafely. */
function snapshotArray(value, maxLength) {
  try {
    if (!Array.isArray(value)) return null;
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, "value")) return null;
    const length = lengthDescriptor.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;

    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => key !== "length" &&
      (typeof key !== "string" || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length))) {
      return null;
    }

    const snapshot = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) return null;
      snapshot.push(descriptor.value);
    }
    return snapshot;
  } catch {
    return null;
  }
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => typeof key !== "string")) throw new TypeError("NON_CANONICAL_RECORD");
    const snapshot = snapshotRecord(value, keys);
    if (!snapshot) throw new TypeError("NON_CANONICAL_RECORD");
    const result = {};
    for (const key of keys.sort()) result[key] = canonicalize(snapshot[key]);
    return result;
  }
  return value;
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(canonicalize(value)));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function deny(reason, requestHash = null) {
  return Object.freeze({
    decision: "DENY",
    reason,
    execution: "DISABLED",
    requestHash
  });
}

/**
 * Evaluate a request to perform read-only analysis.
 * The caller must obtain context from trusted server-side authentication;
 * never pass model-supplied identity, role, or tenant claims here.
 */
export async function authorizeNexusAnalysis({ context, tool, input = {} } = {}) {
  const safeContext = snapshotRecord(context, CONTEXT_KEYS);
  if (!safeContext) return deny("TRUSTED_CONTEXT_REQUIRED");
  if (safeContext.authenticated !== true || safeContext.active !== true) {
    return deny("AUTHENTICATED_ACTIVE_IDENTITY_REQUIRED");
  }
  if (safeContext.serviceIdentity !== "nexus-supra") return deny("NEXUS_SERVICE_IDENTITY_REQUIRED");
  if (typeof safeContext.actorId !== "string" || safeContext.actorId.length < 1 || safeContext.actorId.length > 128) {
    return deny("ACTOR_ID_INVALID");
  }
  if (typeof safeContext.tenantId !== "string" || safeContext.tenantId.length < 1 || safeContext.tenantId.length > 128) {
    return deny("TENANT_CONTEXT_REQUIRED");
  }
  if (safeContext.requestedTenantId !== undefined && safeContext.requestedTenantId !== safeContext.tenantId) {
    return deny("CROSS_TENANT_SCOPE_MISMATCH");
  }

  if (typeof tool !== "string" || !Object.hasOwn(TOOL_REGISTRY, tool)) {
    return deny("TOOL_NOT_ALLOWLISTED");
  }
  const definition = TOOL_REGISTRY[tool];
  if (definition.mode !== "read_only") return deny("NON_READ_ONLY_TOOL_DISABLED");
  if (!definition.roles.includes(safeContext.role)) return deny("ROLE_NOT_AUTHORIZED");

  const safeInput = snapshotRecord(input, definition.inputKeys);
  if (!safeInput) return deny("INPUT_SCHEMA_INVALID");

  let normalizedInput = safeInput;
  if (tool === "security.threat.evaluate") {
    const signals = snapshotArray(safeInput.signals, MAX_SIGNALS);
    if (!signals) return deny("SIGNAL_LIST_INVALID");

    const normalizedSignals = [];
    for (const inputSignal of signals) {
      const signal = snapshotRecord(inputSignal, SIGNAL_KEYS);
      if (!signal) return deny("SIGNAL_SCHEMA_INVALID");
      if (!SIGNAL_CODES.has(signal.code)) return deny("SIGNAL_CODE_NOT_ALLOWLISTED");
      if (!Object.hasOwn(SEVERITY_WEIGHT, signal.severity)) return deny("SIGNAL_SEVERITY_INVALID");
      if (!Number.isSafeInteger(signal.count) || signal.count < 1 || signal.count > MAX_SIGNAL_COUNT) {
        return deny("SIGNAL_COUNT_INVALID");
      }
      normalizedSignals.push(signal);
    }
    normalizedInput = { signals: normalizedSignals };
  }

  const requestHash = await sha256Hex({
    serviceIdentity: safeContext.serviceIdentity,
    actorId: safeContext.actorId,
    tenantId: safeContext.tenantId,
    role: safeContext.role,
    tool,
    version: definition.version,
    input: normalizedInput
  });

  return Object.freeze({
    decision: "ALLOW_READ_ONLY_ANALYSIS",
    reason: "ALLOWLISTED_TENANT_SCOPED_ANALYSIS",
    execution: "DISABLED",
    tool,
    toolVersion: definition.version,
    tenantId: safeContext.tenantId,
    requestHash
  });
}

/**
 * Deterministic signal triage. This is a prioritization aid, not a probability
 * of compromise and not a substitute for incident response or human review.
 */
export function evaluateThreatSignals(signals) {
  const safeSignals = snapshotArray(signals, MAX_SIGNALS);
  if (!safeSignals) return Object.freeze({ ok: false, error: "SIGNAL_LIST_INVALID" });

  let score = 0;
  let critical = false;
  const counts = Object.create(null);

  for (const inputSignal of safeSignals) {
    const signal = snapshotRecord(inputSignal, SIGNAL_KEYS);
    if (!signal) return Object.freeze({ ok: false, error: "SIGNAL_SCHEMA_INVALID" });
    if (!SIGNAL_CODES.has(signal.code)) return Object.freeze({ ok: false, error: "SIGNAL_CODE_NOT_ALLOWLISTED" });
    if (!Object.hasOwn(SEVERITY_WEIGHT, signal.severity)) {
      return Object.freeze({ ok: false, error: "SIGNAL_SEVERITY_INVALID" });
    }
    if (!Number.isSafeInteger(signal.count) || signal.count < 1 || signal.count > MAX_SIGNAL_COUNT) {
      return Object.freeze({ ok: false, error: "SIGNAL_COUNT_INVALID" });
    }
    counts[signal.code] = (counts[signal.code] || 0) + 1;
    if (signal.severity === "critical") critical = true;
    score += SEVERITY_WEIGHT[signal.severity] * Math.min(signal.count, 5);
  }

  const level = critical || score >= 36 ? "CRITICAL"
    : score >= 18 ? "HIGH"
      : score >= 6 ? "ELEVATED"
        : score > 0 ? "GUARDED"
          : "NORMAL";

  return Object.freeze({
    ok: true,
    level,
    score: Math.min(score, 10_000),
    signalTypes: Object.keys(counts).length,
    signalRecords: safeSignals.length,
    recommendedHandling: level === "CRITICAL" ? "HUMAN_INCIDENT_RESPONSE_NOW"
      : level === "HIGH" ? "PRIORITY_HUMAN_REVIEW"
        : level === "ELEVATED" ? "INVESTIGATE_AND_CORRELATE"
          : level === "GUARDED" ? "MONITOR_AND_REASSESS"
            : "CONTINUE_ROUTINE_MONITORING",
    autonomousAction: "NONE"
  });
}

export const nexusSupraCapabilities = Object.freeze({
  engine: "NEXUS_SUPRA_POLICY_CORE",
  version: 1,
  executionEnabled: false,
  networkAccess: false,
  secretAccess: false,
  financialAuthority: false,
  productionAuthority: false,
  tools: Object.freeze(Object.keys(TOOL_REGISTRY))
});
