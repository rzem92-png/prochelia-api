import {
  authorizeNexusAnalysis,
  evaluateThreatSignals
} from "./core.js";
import { correlateThreatEvents } from "./threat-memory.js";

const MAX_SIGNALS = 50;
const MAX_EVENTS = 200;

/**
 * Compose the existing Nexus Supra security policy and threat-correlation
 * functions into one bounded, read-only review.
 *
 * context MUST be derived by the authenticated server, never from model or
 * browser input. This coordinator has no adapters and cannot execute actions.
 */
export async function coordinateSecurityMission({
  context,
  signals = [],
  events = [],
  now = Date.now()
} = {}) {
  if (!Array.isArray(signals) || signals.length > MAX_SIGNALS) {
    return Object.freeze({ ok: false, error: "SIGNAL_LIST_INVALID" });
  }
  if (!Array.isArray(events) || events.length > MAX_EVENTS) {
    return Object.freeze({ ok: false, error: "EVENT_BATCH_INVALID" });
  }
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

  const correlation = correlateThreatEvents({
    tenantId: context.tenantId,
    events,
    now
  });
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
    tenantId: context.tenantId,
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
