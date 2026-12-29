const TRANSITIONS = Object.freeze({
  QUEUING: new Set(["QUEUING", "QUEUED", "RUNNING", "PARTIAL", "FAILED"]),
  QUEUED: new Set(["QUEUED", "RUNNING", "PARTIAL", "BLOCKED", "FAILED", "ADVISORY_READY"]),
  RUNNING: new Set(["RUNNING", "QUEUED", "PARTIAL", "BLOCKED", "FAILED", "ADVISORY_READY"]),
  PARTIAL: new Set(["PARTIAL", "QUEUING", "QUEUED", "RUNNING", "BLOCKED", "FAILED", "ADVISORY_READY"]),
  FAILED: new Set(["FAILED"]),
  BLOCKED: new Set(["BLOCKED"]),
  ADVISORY_READY: new Set(["ADVISORY_READY"])
});

/**
 * Terminal states deliberately have no automatic recovery edge.
 * A future retry feature must be an explicit, separately authorized operation.
 */
export function canTransitionForgeStatus(from, to) {
  return typeof from === "string" && typeof to === "string" &&
    Boolean(TRANSITIONS[from]?.has(to));
}

export function forgeStatusTransitionReason(from, to) {
  return canTransitionForgeStatus(from, to)
    ? null
    : "FORGE_INVALID_STATUS_TRANSITION";
}
