/**
 * Nexus Supra threat memory — bounded, tenant-scoped event correlation.
 *
 * Pure functions only: no persistence, network, model calls, PII, or actions.
 * A hash chain is tamper-evident only when checkpoints are independently
 * anchored outside the system that stores the events.
 */
const MAX_EVENTS = 200;
const MAX_EVENT_AGE_MS = 24 * 60 * 60 * 1000;
const CODES = new Set([
  "AUTH_FAILURE_BURST",
  "CROSS_TENANT_ACCESS",
  "UNEXPECTED_EGRESS",
  "RATE_LIMIT_SPIKE",
  "PRIVILEGE_CHANGE",
  "AUDIT_GAP"
]);
const SEVERITIES = new Set(["info", "low", "medium", "high", "critical"]);
const WEIGHTS = Object.freeze({ info: 0, low: 1, medium: 3, high: 7, critical: 12 });

function snapshotRecord(value, allowedKeys) {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return null;
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some((key) => typeof key !== "string" || !allowedKeys.includes(key))) return null;
    const snapshot = Object.create(null);
    for (const key of ownKeys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) return null;
      snapshot[key] = descriptor.value;
    }
    return snapshot;
  } catch {
    // Proxies and hostile reflection traps are untrusted input, not fatal errors.
    return null;
  }
}
/** Snapshot a dense array without invoking accessors or trusting proxy traps. */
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

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    const snapshot = snapshotRecord(value, keys);
    if (!snapshot) throw new TypeError("NON_CANONICAL_RECORD");
    const out = {};
    for (const key of keys.sort()) out[key] = canonical(snapshot[key]);
    return out;
  }
  return value;
}
async function digest(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(canonical(value)));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Correlate minimized event metadata for exactly one trusted tenant.
 * Never pass user-controlled tenant scope; tenantId must come from auth.
 */
export function correlateThreatEvents({ tenantId, events, now = Date.now() } = {}) {
  if (typeof tenantId !== "string" || tenantId.length < 1 || tenantId.length > 128) {
    return Object.freeze({ ok: false, error: "TENANT_SCOPE_REQUIRED" });
  }
  const safeEvents = snapshotArray(events, MAX_EVENTS);
  if (!safeEvents) {
    return Object.freeze({ ok: false, error: "EVENT_BATCH_INVALID" });
  }
  if (!Number.isSafeInteger(now) || now < 0) {
    return Object.freeze({ ok: false, error: "REFERENCE_TIME_INVALID" });
  }

  const aggregate = Object.create(null);
  let score = 0;
  let critical = false;
  let earliest = null;
  let latest = null;
  const seenEventIds = new Set();

  for (const inputEvent of safeEvents) {
    const event = snapshotRecord(inputEvent, [
      "eventId", "tenantId", "code", "severity", "count", "occurredAt"
    ]);
    if (!event) return Object.freeze({ ok: false, error: "EVENT_SCHEMA_INVALID" });

    if (typeof event.eventId !== "string" || event.eventId.length < 1 || event.eventId.length > 128) {
      return Object.freeze({ ok: false, error: "EVENT_ID_INVALID" });
    }
    if (seenEventIds.has(event.eventId)) return Object.freeze({ ok: false, error: "EVENT_ID_DUPLICATE" });
    seenEventIds.add(event.eventId);
    if (event.tenantId !== tenantId) {
      return Object.freeze({ ok: false, error: "CROSS_TENANT_EVENT_REJECTED" });
    }
    if (!CODES.has(event.code)) return Object.freeze({ ok: false, error: "EVENT_CODE_NOT_ALLOWLISTED" });
    if (!SEVERITIES.has(event.severity)) return Object.freeze({ ok: false, error: "EVENT_SEVERITY_INVALID" });
    if (!Number.isSafeInteger(event.count) || event.count < 1 || event.count > 1_000_000) {
      return Object.freeze({ ok: false, error: "EVENT_COUNT_INVALID" });
    }

    const timestamp = Date.parse(event.occurredAt);
    if (!Number.isFinite(timestamp) || timestamp > now || now - timestamp > MAX_EVENT_AGE_MS) {
      return Object.freeze({ ok: false, error: "EVENT_TIMESTAMP_OUT_OF_WINDOW" });
    }
    if (earliest === null || timestamp < earliest) earliest = timestamp;
    if (latest === null || timestamp > latest) latest = timestamp;

    const bucket = aggregate[event.code] || (aggregate[event.code] = {
      occurrences: 0,
      totalCount: 0,
      maxSeverity: "info",
      firstSeen: timestamp,
      lastSeen: timestamp
    });
    bucket.occurrences += 1;
    bucket.totalCount = Math.min(1_000_000, bucket.totalCount + event.count);
    if (WEIGHTS[event.severity] > WEIGHTS[bucket.maxSeverity]) bucket.maxSeverity = event.severity;
    bucket.firstSeen = Math.min(bucket.firstSeen, timestamp);
    bucket.lastSeen = Math.max(bucket.lastSeen, timestamp);
    score += WEIGHTS[event.severity] * Math.min(event.count, 5);
    if (event.severity === "critical") critical = true;
  }

  const patterns = Object.entries(aggregate)
    .filter(([, value]) => value.occurrences >= 3 || value.maxSeverity === "critical")
    .map(([code, value]) => Object.freeze({
      code,
      occurrences: value.occurrences,
      maxSeverity: value.maxSeverity,
      recurring: value.occurrences >= 3,
      critical: value.maxSeverity === "critical"
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const level = critical || score >= 36 ? "CRITICAL"
    : score >= 18 ? "HIGH"
      : score >= 6 ? "ELEVATED"
        : score > 0 ? "GUARDED"
          : "NORMAL";

  const summary = Object.fromEntries(Object.entries(aggregate).map(([code, value]) => [
    code,
    Object.freeze({
      occurrences: value.occurrences,
      totalCount: value.totalCount,
      maxSeverity: value.maxSeverity,
      firstSeen: new Date(value.firstSeen).toISOString(),
      lastSeen: new Date(value.lastSeen).toISOString()
    })
  ]));

  return Object.freeze({
    ok: true,
    tenantId,
    eventCount: safeEvents.length,
    window: earliest === null ? null : Object.freeze({
      from: new Date(earliest).toISOString(),
      to: new Date(latest).toISOString()
    }),
    level,
    score: Math.min(score, 10_000),
    recurringPatterns: Object.freeze(patterns),
    summary: Object.freeze(summary),
    recommendedHandling: level === "CRITICAL" ? "HUMAN_INCIDENT_RESPONSE_NOW"
      : level === "HIGH" ? "PRIORITY_HUMAN_REVIEW"
        : level === "ELEVATED" ? "INVESTIGATE_AND_CORRELATE"
          : level === "GUARDED" ? "MONITOR_AND_REASSESS"
            : "CONTINUE_ROUTINE_MONITORING",
    autonomousAction: "NONE",
    persistence: "NOT_CONFIGURED"
  });
}

/**
 * Create a hash-linked checkpoint over already-minimized audit metadata.
 * Store/anchor the resulting hash in an independently administered,
 * immutable destination before treating it as meaningful tamper evidence.
 */
export async function buildAuditCheckpoint({ sequence, previousHash, entries } = {}) {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    return Object.freeze({ ok: false, error: "SEQUENCE_INVALID" });
  }
  if (previousHash !== null && (typeof previousHash !== "string" || !/^[a-f0-9]{64}$/.test(previousHash))) {
    return Object.freeze({ ok: false, error: "PREVIOUS_HASH_INVALID" });
  }
  const inputEntries = snapshotArray(entries, 100);
  if (!inputEntries || inputEntries.length < 1) {
    return Object.freeze({ ok: false, error: "CHECKPOINT_ENTRIES_INVALID" });
  }

  const safeEntries = [];
  for (const inputEntry of inputEntries) {
    const entry = snapshotRecord(inputEntry, ["eventHash", "category", "severity", "occurredAt"]);
    if (!entry) return Object.freeze({ ok: false, error: "CHECKPOINT_ENTRY_SCHEMA_INVALID" });
    if (typeof entry.eventHash !== "string" || !/^[a-f0-9]{64}$/.test(entry.eventHash)) {
      return Object.freeze({ ok: false, error: "EVENT_HASH_INVALID" });
    }
    if (typeof entry.category !== "string" || !CODES.has(entry.category)) {
      return Object.freeze({ ok: false, error: "EVENT_CATEGORY_INVALID" });
    }
    if (typeof entry.severity !== "string" || !SEVERITIES.has(entry.severity)) {
      return Object.freeze({ ok: false, error: "EVENT_SEVERITY_INVALID" });
    }
    if (!Number.isFinite(Date.parse(entry.occurredAt))) {
      return Object.freeze({ ok: false, error: "EVENT_TIMESTAMP_INVALID" });
    }
    safeEntries.push({
      eventHash: entry.eventHash,
      category: entry.category,
      severity: entry.severity,
      occurredAt: new Date(entry.occurredAt).toISOString()
    });
  }

  const payload = {
    version: 1,
    sequence,
    previousHash,
    entries: safeEntries
  };
  return Object.freeze({
    ok: true,
    ...payload,
    checkpointHash: await digest(payload),
    anchoring: "EXTERNAL_IMMUTABLE_ANCHOR_REQUIRED"
  });
}
