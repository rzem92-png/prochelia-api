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

function isPlainRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isPlainRecord(value)) {
    const result = {};
    for (const key of Object.keys(value).sort()) result[key] = canonicalize(value[key]);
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
  if (!isPlainRecord(context)) return deny("TRUSTED_CONTEXT_REQUIRED");
  if (context.authenticated !== true || context.active !== true) return deny("AUTHENTICATED_ACTIVE_IDENTITY_REQUIRED");
  if (context.serviceIdentity !== "nexus-supra") return deny("NEXUS_SERVICE_IDENTITY_REQUIRED");
  if (typeof context.actorId !== "string" || context.actorId.length < 1 || context.actorId.length > 128) {
    return deny("ACTOR_ID_INVALID");
  }
  if (typeof context.tenantId !== "string" || context.tenantId.length < 1 || context.tenantId.length > 128) {
    return deny("TENANT_CONTEXT_REQUIRED");
  }
  if (context.requestedTenantId !== undefined && context.requestedTenantId !== context.tenantId) {
    return deny("CROSS_TENANT_SCOPE_MISMATCH");
  }

  const definition = TOOL_REGISTRY[tool];
  if (!definition) return deny("TOOL_NOT_ALLOWLISTED");
  if (definition.mode !== "read_only") return deny("NON_READ_ONLY_TOOL_DISABLED");
  if (!definition.roles.includes(context.role)) return deny("ROLE_NOT_AUTHORIZED");
  if (!isPlainRecord(input) || !hasOnlyKeys(input, definition.inputKeys)) return deny("INPUT_SCHEMA_INVALID");

  if (tool === "security.threat.evaluate") {
    if (!Array.isArray(input.signals) || input.signals.length > MAX_SIGNALS) {
      return deny("SIGNAL_LIST_INVALID");
    }
    for (const signal of input.signals) {
      if (!isPlainRecord(signal) || !hasOnlyKeys(signal, ["code", "severity", "count"])) {
        return deny("SIGNAL_SCHEMA_INVALID");
      }
      if (!SIGNAL_CODES.has(signal.code)) return deny("SIGNAL_CODE_NOT_ALLOWLISTED");
      if (!Object.hasOwn(SEVERITY_WEIGHT, signal.severity)) return deny("SIGNAL_SEVERITY_INVALID");
      if (!Number.isSafeInteger(signal.count) || signal.count < 1 || signal.count > MAX_SIGNAL_COUNT) {
        return deny("SIGNAL_COUNT_INVALID");
      }
    }
  }

  const requestHash = await sha256Hex({
    serviceIdentity: context.serviceIdentity,
    actorId: context.actorId,
    tenantId: context.tenantId,
    role: context.role,
    tool,
    version: definition.version,
    input
  });

  return Object.freeze({
    decision: "ALLOW_READ_ONLY_ANALYSIS",
    reason: "ALLOWLISTED_TENANT_SCOPED_ANALYSIS",
    execution: "DISABLED",
    tool,
    toolVersion: definition.version,
    tenantId: context.tenantId,
    requestHash
  });
}

/**
 * Deterministic signal triage. This is a prioritization aid, not a probability
 * of compromise and not a substitute for incident response or human review.
 */
export function evaluateThreatSignals(signals) {
  if (!Array.isArray(signals) || signals.length > MAX_SIGNALS) {
    return Object.freeze({ ok: false, error: "SIGNAL_LIST_INVALID" });
  }

  let score = 0;
  let critical = false;
  const counts = Object.create(null);

  for (const signal of signals) {
    if (!isPlainRecord(signal) || !hasOnlyKeys(signal, ["code", "severity", "count"])) {
      return Object.freeze({ ok: false, error: "SIGNAL_SCHEMA_INVALID" });
    }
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
    signalRecords: signals.length,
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
