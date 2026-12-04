/** Outbox dead-letter eligibility preflight; candidate only, never moves or mutates. */
const INPUT = ["scope", "snapshot", "decision", "nowMs"];
const SCOPE = ["tenantId", "eventId", "consumer", "outboxFingerprint", "purpose"];
const SNAPSHOT = ["status", "tenantId", "eventId", "consumer", "outboxFingerprint", "attemptCount", "maxAttempts", "createdAtMs", "lastAttemptAtMs", "retryDeadlineMs", "failureCode", "nonRetryable", "policyVersion", "snapshotFingerprint"];
const DECISION = ["reason", "expectedSnapshotFingerprint", "requestedAtMs", "manualReviewRequired"];
const ID = /^[A-Za-z0-9._:-]{1,128}$/;
const HASH = /^[a-f0-9]{64}$/;
const RETRYABLE = new Set(["transient_failure", "rate_limited", "delivery_timeout"]);
const PERMANENT = new Set(["invalid_payload", "authorization_denied", "resource_not_found", "policy_rejected"]);
const blocked = code => ({ outcome: "blocked", code, deadLetterCandidate: false, deadLetterRecordCreated: false, retryScheduleCancelled: false, dispatchAttempted: false, mutationPerformed: false, executionAllowed: false });
function exact(value, keys) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    const own = Reflect.ownKeys(value);
    if (own.length !== keys.length || !own.every(k => typeof k === "string" && keys.includes(k))) return false;
    return keys.every(k => { const d = Object.getOwnPropertyDescriptor(value, k); return !!d && Object.hasOwn(d, "value") && d.enumerable; });
  } catch { return false; }
}
const id = value => typeof value === "string" && ID.test(value);
const hash = value => typeof value === "string" && HASH.test(value);
const time = value => Number.isSafeInteger(value) && value >= 0;
function evaluate(input) {
  if (!exact(input, INPUT)) return blocked("INPUT_SHAPE");
  const { scope: s, snapshot: x, decision: d, nowMs } = input;
  if (!exact(s, SCOPE) || !exact(x, SNAPSHOT) || !exact(d, DECISION)) return blocked("SHAPE_INVALID");
  if (![s.tenantId, s.eventId, s.consumer, s.purpose, x.tenantId, x.eventId, x.consumer, x.policyVersion].every(id) ||
      !hash(s.outboxFingerprint) || !hash(x.outboxFingerprint) || !hash(x.snapshotFingerprint) || !hash(d.expectedSnapshotFingerprint) ||
      ![x.attemptCount, x.maxAttempts, x.createdAtMs, x.lastAttemptAtMs, x.retryDeadlineMs, d.requestedAtMs, nowMs].every(time) ||
      typeof x.nonRetryable !== "boolean" || typeof d.manualReviewRequired !== "boolean") return blocked("VALUE_INVALID");
  if (s.purpose !== "creator_data_rights_outbox_dead_letter_eligibility_preflight") return blocked("PURPOSE_INVALID");
  if (["tenantId", "eventId", "consumer"].some(k => s[k] !== x[k]) || s.outboxFingerprint !== x.outboxFingerprint) return blocked("SCOPE_BINDING_INVALID");
  if (x.status !== "failed") return blocked("OUTBOX_STATUS_INVALID");
  if (x.maxAttempts !== 8 || x.attemptCount < 1 || x.attemptCount > x.maxAttempts) return blocked("ATTEMPT_POLICY_INVALID");
  if (x.createdAtMs > x.lastAttemptAtMs || x.lastAttemptAtMs > nowMs || x.retryDeadlineMs <= x.createdAtMs || x.retryDeadlineMs > x.createdAtMs + 86400000) return blocked("CHRONOLOGY_OR_DEADLINE_INVALID");
  if (d.expectedSnapshotFingerprint !== x.snapshotFingerprint || d.requestedAtMs < x.lastAttemptAtMs || d.requestedAtMs > nowMs) return blocked("SNAPSHOT_BINDING_OR_TIME_INVALID");
  if (d.manualReviewRequired !== true) return blocked("MANUAL_REVIEW_REQUIRED");
  let reasonValid = false;
  if (d.reason === "attempts_exhausted") reasonValid = x.attemptCount === x.maxAttempts && x.nonRetryable === false && RETRYABLE.has(x.failureCode);
  else if (d.reason === "deadline_expired") reasonValid = x.nonRetryable === false && RETRYABLE.has(x.failureCode) && x.attemptCount < x.maxAttempts && nowMs >= x.retryDeadlineMs;
  else if (d.reason === "permanent_failure") reasonValid = x.nonRetryable === true && PERMANENT.has(x.failureCode);
  else return blocked("DISPOSITION_REASON_INVALID");
  if (!reasonValid) return blocked("DISPOSITION_NOT_ELIGIBLE");
  return { outcome: "dead_letter_review_candidate", deadLetterCandidate: true, reason: d.reason, tenantBound: true, eventBound: true, consumerBound: true, outboxFingerprintBound: true, snapshotFingerprintBound: true, retryPolicyChecked: true, manualReviewRequired: true, dispositionApproved: false, deadLetterRecordCreated: false, retryScheduleCancelled: false, payloadReturned: false, dispatchAttempted: false, mutationPerformed: false, executionAllowed: false };
}
export function creatorDataRightsOutboxDeadLetterEligibilityPreflight(input) { try { return evaluate(input); } catch { return blocked("UNSAFE_INPUT"); } }
