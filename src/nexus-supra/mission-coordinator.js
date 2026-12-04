import {
  authorizeNexusAnalysis,
  evaluateThreatSignals
} from "./core.js";
import { correlateThreatEvents } from "./threat-memory.js";

const MAX_SIGNALS = 50;
const MAX_EVENTS = 200;
const REQUEST_KEYS = ["context", "signals", "events", "now"];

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
    return null;
  }
}

function snapshotArray(value, maxLength) {
  try {
    if (!Array.isArray(value)) return null;
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, "value")) return null;
    const length = lengthDescriptor.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => key !== "length" &&
      (typeof key !== "string" || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length))) return null;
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

/**
 * Compose the deterministic policy core and bounded threat correlation into
 * one read-only review. All request containers are snapshotted from own data
 * descriptors; identity and tenant scope still come only from trusted auth.
 */
export async function coordinateSecurityMission(options = {}) {
  const request = snapshotRecord(options, REQUEST_KEYS);
  if (!request) return Object.freeze({ ok: false, error: "MISSION_REQUEST_INVALID" });

  const context = request.context;
  const signals = snapshotArray(request.signals === undefined ? [] : request.signals, MAX_SIGNALS);
  if (!signals) return Object.freeze({ ok: false, error: "SIGNAL_LIST_INVALID" });
  const events = snapshotArray(request.events === undefined ? [] : request.events, MAX_EVENTS);
  if (!events) return Object.freeze({ ok: false, error: "EVENT_BATCH_INVALID" });
  const now = request.now === undefined ? Date.now() : request.now;
  if (!Number.isSafeInteger(now) || now < 0) {
    return Object.freeze({ ok: false, error: "REFERENCE_TIME_INVALID" });
  }

  const postureAuthorization = await authorizeNexusAnalysis({
    context,
    tool: "security.posture.snapshot"
  });
  if (postureAuthorization.decision !== "ALLOW_READ_ONLY_ANALYSIS") {
    return Object.freeze({
      ok: false,
      stage: "POSTURE_AUTHORIZATION",
      denial: postureAuthorization
    });
  }

  const threatAuthorization = await authorizeNexusAnalysis({
    context,
    tool: "security.threat.evaluate",
    input: { signals }
  });
  if (threatAuthorization.decision !== "ALLOW_READ_ONLY_ANALYSIS") {
    return Object.freeze({
      ok: false,
      stage: "THREAT_AUTHORIZATION",
      denial: threatAuthorization
    });
  }

  const triage = evaluateThreatSignals(signals);
  if (!triage.ok) {
    return Object.freeze({ ok: false, stage: "SIGNAL_TRIAGE", error: triage.error });
  }

  const tenantId = postureAuthorization.tenantId;
  const correlation = correlateThreatEvents({ tenantId, events, now });
  if (!correlation.ok) {
    return Object.freeze({
      ok: false,
      stage: "EVENT_CORRELATION",
      error: correlation.error
    });
  }

  const levels = ["NORMAL", "GUARDED", "ELEVATED", "HIGH", "CRITICAL"];
  const priority = levels.indexOf(triage.level) >= levels.indexOf(correlation.level)
    ? triage.level
    : correlation.level;

  return Object.freeze({
    ok: true,
    mission: "SECURITY_REVIEW",
    tenantId,
    authorizations: Object.freeze({
      posture: postureAuthorization.decision,
      threat: threatAuthorization.decision
    }),
    priority,
    triage,
    correlation,
    recommendedHandling: priority === "CRITICAL"
      ? "HUMAN_INCIDENT_RESPONSE_NOW"
      : priority === "HIGH"
        ? "PRIORITY_HUMAN_REVIEW"
        : priority === "ELEVATED"
          ? "INVESTIGATE_AND_CORRELATE"
          : priority === "GUARDED"
            ? "MONITOR_AND_REASSESS"
            : "CONTINUE_ROUTINE_MONITORING",
    execution: "DISABLED",
    persistence: "NOT_CONFIGURED",
    networkAccess: false,
    secretAccess: false,
    financialAuthority: false,
    productionAuthority: false
  });
}
