const MAX_BODY_BYTES = 8192;
const TOKEN_MIN_LENGTH = 32;
const EVENT_ID = /^[a-f0-9]{32,64}$/;
const CORRELATION_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const SEVERITIES = new Set(["INFO", "LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const CATEGORIES = new Set([
  "AUTHENTICATION", "AUTHORIZATION", "TENANT_ISOLATION", "API_SECURITY",
  "SUPPLY_CHAIN", "SECRETS", "BACKUP_RECOVERY", "AVAILABILITY",
  "PRIVACY", "DATA_RETENTION", "COMPLIANCE_GAP", "FRAUD_SIGNAL"
]);
const SECRET_OR_PERSONAL_PATTERN =
  /(?:Bearer\s+[A-Za-z0-9._~+\/-]{16,}|(?:api[_-]?key|password|secret|token|private[_-]?key)\s*[:=]\s*\S{8,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\b\d{10,}\b|(?<!\w)\+?\d(?:[\s().-]*\d){9,}(?!\w))/i;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

function validText(value, max) {
  return typeof value === "string" && value.trim().length > 0 &&
    value.length <= max && !/[\u0000-\u001f]/.test(value) &&
    !SECRET_OR_PERSONAL_PATTERN.test(value);
}

export function validateSentinelEnvelope(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, reason: "INVALID_EVENT" };
  }
  const common = ["event_id", "event_type", "correlation_id", "occurred_at"];
  const allowed = input.event_type === "HEARTBEAT"
    ? [...common, "component", "status"]
    : input.event_type === "SECURITY_FINDING"
      ? [...common, "finding"]
      : input.event_type === "AUDIT_EVENT"
        ? [...common, "details"]
        : [];
  if (!allowed.length || Object.keys(input).some(key => !allowed.includes(key)) ||
      !EVENT_ID.test(input.event_id || "") ||
      !CORRELATION_ID.test(input.correlation_id || "") ||
      typeof input.occurred_at !== "string" ||
      !Number.isFinite(Date.parse(input.occurred_at))) {
    return { ok: false, reason: "INVALID_EVENT" };
  }
  if (input.event_type === "HEARTBEAT") {
    if (!["API_PREVIEW", "NEXUS_PREVIEW", "SENTINEL_RUNTIME"].includes(input.component) ||
        !["HEALTHY", "DEGRADED"].includes(input.status)) {
      return { ok: false, reason: "INVALID_HEARTBEAT" };
    }
  }
  if (input.event_type === "SECURITY_FINDING") {
    const f = input.finding;
    const keys = ["severity", "category", "title", "summary", "evidence_refs"];
    if (!f || typeof f !== "object" || Array.isArray(f) ||
        Object.keys(f).some(key => !keys.includes(key)) ||
        !SEVERITIES.has(f.severity) || !CATEGORIES.has(f.category) ||
        !validText(f.title, 160) || !validText(f.summary, 1000) ||
        !Array.isArray(f.evidence_refs) || f.evidence_refs.length > 20 ||
        f.evidence_refs.some(ref => typeof ref !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(ref))) {
      return { ok: false, reason: "FINDING_INVALID_OR_SENSITIVE" };
    }
  }
  if (input.event_type === "AUDIT_EVENT") {
    const d = input.details;
    if (!d || typeof d !== "object" || Array.isArray(d) ||
        Object.keys(d).some(key => !["event_name", "result", "evidence_ref"].includes(key)) ||
        !/^[A-Z0-9_]{3,64}$/.test(d.event_name || "") ||
        !["PASS", "FAIL", "BLOCKED"].includes(d.result) ||
        (d.evidence_ref != null && !/^[A-Za-z0-9._:-]{1,128}$/.test(d.evidence_ref))) {
      return { ok: false, reason: "AUDIT_EVENT_INVALID" };
    }
  }
  return { ok: true };
}

async function tokenMatches(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" ||
      expected.length < TOKEN_MIN_LENGTH || provided.length !== expected.length) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  let diff = 0;
  const left = new Uint8Array(a), right = new Uint8Array(b);
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

export class SentinelRuntime {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sentinel_events (
          event_id TEXT PRIMARY KEY NOT NULL,
          event_type TEXT NOT NULL CHECK(event_type IN ('HEARTBEAT','SECURITY_FINDING','AUDIT_EVENT')),
          correlation_id TEXT NOT NULL,
          occurred_at TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          payload_sha256 TEXT NOT NULL CHECK(length(payload_sha256) = 64),
          received_at TEXT NOT NULL
        )
      `);
      ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS idx_sentinel_events_type_received ON sentinel_events(event_type, received_at)");
      ctx.storage.sql.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_sentinel_events_no_update
        BEFORE UPDATE ON sentinel_events
        BEGIN SELECT RAISE(ABORT, 'SENTINEL_LEDGER_APPEND_ONLY'); END
      `);
      ctx.storage.sql.exec(`
        CREATE TRIGGER IF NOT EXISTS trg_sentinel_events_no_delete
        BEFORE DELETE ON sentinel_events
        BEGIN SELECT RAISE(ABORT, 'SENTINEL_LEDGER_APPEND_ONLY'); END
      `);
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/internal/events" && url.pathname !== "/internal/health") {
      return json({ ok: false, error: "NOT_FOUND" }, 404);
    }
    const authorization = request.headers.get("authorization") || "";
    const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!this.env?.SENTINEL_RUNTIME_TOKEN ||
        !(await tokenMatches(supplied, this.env.SENTINEL_RUNTIME_TOKEN))) {
      return json({ ok: false, error: "UNAUTHORIZED" }, 401);
    }
    if (url.pathname === "/internal/health") {
      if (request.method !== "GET") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
      const rows = this.ctx.storage.sql.exec(
        "SELECT event_type, COUNT(*) AS total FROM sentinel_events GROUP BY event_type"
      ).toArray();
      return json({ ok: true, service: "SENTINEL_RUNTIME", mode: "PREVIEW_INTERNAL",
        append_only: true, production_enabled: false, totals: rows });
    }
    if (request.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      return json({ ok: false, error: "JSON_REQUIRED" }, 415);
    }
    const declared = Number(request.headers.get("content-length") || 0);
    if (declared > MAX_BODY_BYTES) return json({ ok: false, error: "PAYLOAD_TOO_LARGE" }, 413);
    let raw;
    try { raw = await request.text(); } catch { return json({ ok: false, error: "INVALID_JSON" }, 400); }
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return json({ ok: false, error: "PAYLOAD_TOO_LARGE" }, 413);
    }
    let event;
    try { event = JSON.parse(raw); } catch { return json({ ok: false, error: "INVALID_JSON" }, 400); }
    const validation = validateSentinelEnvelope(event);
    if (!validation.ok) return json({ ok: false, error: validation.reason }, 400);
    const canonical = JSON.stringify(event);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
    const hash = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
    const existing = this.ctx.storage.sql.exec(
      "SELECT payload_sha256 FROM sentinel_events WHERE event_id = ? LIMIT 1", event.event_id
    ).toArray()[0];
    if (existing) {
      if (existing.payload_sha256 === hash) return json({ ok: true, duplicate: true, event_id: event.event_id });
      return json({ ok: false, error: "EVENT_ID_CONFLICT" }, 409);
    }
    try {
      this.ctx.storage.sql.exec(
        "INSERT INTO sentinel_events(event_id,event_type,correlation_id,occurred_at,payload_json,payload_sha256,received_at) VALUES(?,?,?,?,?,?,?)",
        event.event_id, event.event_type, event.correlation_id, event.occurred_at,
        canonical, hash, new Date().toISOString()
      );
    } catch (error) {
      // Concurrent Durable Object requests can both pass the initial read.
      // Resolve a unique-key race as an exact replay or a deterministic conflict.
      const raced = this.ctx.storage.sql.exec(
        "SELECT payload_sha256 FROM sentinel_events WHERE event_id = ? LIMIT 1", event.event_id
      ).toArray()[0];
      if (!raced) throw error;
      if (raced.payload_sha256 === hash) {
        return json({ ok: true, duplicate: true, event_id: event.event_id });
      }
      return json({ ok: false, error: "EVENT_ID_CONFLICT" }, 409);
    }
    return json({ ok: true, duplicate: false, event_id: event.event_id }, 201);
  }
}
