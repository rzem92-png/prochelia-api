import { containsSensitiveInput } from "./nexus-supra-input-guard.js";
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const ACTION = /^[A-Z][A-Z0-9_]{1,63}$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_PAYLOAD_BYTES = 2048;
const REQUEST_TTL_MS = 15 * 60 * 1000;
const TWO_PERSON_ACTIONS = new Set(["MONEY_MOVEMENT", "REFUND", "CONTRACT", "LEGAL", "IDENTITY", "SUSPENSION", "SENSITIVE_DATA", "SAFETY", "SECURITY", "CRISIS", "FINANCE"]);

function canonical(value, depth = 0) {
  if (depth > 8) throw new TypeError("PAYLOAD_TOO_DEEP");
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("INVALID_PAYLOAD_NUMBER");
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 100) throw new TypeError("PAYLOAD_ARRAY_TOO_LARGE");
    return value.map((item) => canonical(item, depth + 1));
  }
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new TypeError("INVALID_PAYLOAD_VALUE");
  }
  const output = {};
  for (const key of Object.keys(value).sort()) {
    if (["__proto__", "constructor", "prototype"].includes(key)) throw new TypeError("INVALID_PAYLOAD_KEY");
    output[key] = canonical(value[key], depth + 1);
  }
  return output;
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fail(code, status = 400) {
  return { ok: false, code, status };
}

function verifiedTenant(tenant, permission) {
  return Boolean(
    tenant && ID.test(tenant.organization_id || "") &&
    ID.test(tenant.user_id || "") && tenant.role === "OWNER" &&
    Array.isArray(tenant.permissions) && tenant.permissions.includes(permission)
  );
}

export async function createNexusApprovalRequest(db, tenant, input, now = Date.now()) {
  if (!verifiedTenant(tenant, "nexus:execute")) return fail("VERIFIED_OWNER_CONTEXT_REQUIRED", 403);
  if (!db?.batch || !db?.prepare) return fail("APPROVAL_DATABASE_UNAVAILABLE", 503);
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !["action", "resource_id", "payload", "amount_cents", "currency", "reason", "risk", "required_approvals"].includes(key))) {
    return fail("INVALID_APPROVAL_REQUEST_SCHEMA");
  }
  if (!ACTION.test(input.action || "") || !ID.test(input.resource_id || "")) return fail("INVALID_APPROVAL_ACTION_OR_RESOURCE");
  if (typeof input.reason !== "string" || input.reason.trim().length < 8 || input.reason.trim().length > 500) return fail("INVALID_APPROVAL_REASON");
  if (containsSensitiveInput(input.reason)) return fail("SENSITIVE_APPROVAL_REASON_NOT_ALLOWED");
  if (!["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(input.risk)) return fail("INVALID_APPROVAL_RISK");
  if (![1, 2].includes(input.required_approvals)) return fail("INVALID_APPROVAL_COUNT");
  if ((TWO_PERSON_ACTIONS.has(input.action) || ["HIGH", "CRITICAL"].includes(input.risk)) && input.required_approvals !== 2) return fail("TWO_PERSON_APPROVAL_REQUIRED");
  if (input.amount_cents !== undefined && (!Number.isSafeInteger(input.amount_cents) || input.amount_cents < 0)) return fail("INVALID_APPROVAL_AMOUNT");
  if (input.amount_cents !== undefined && (typeof input.currency !== "string" || !CURRENCY.test(input.currency))) return fail("INVALID_APPROVAL_CURRENCY");
  if (input.amount_cents === undefined && input.currency !== undefined) return fail("CURRENCY_WITHOUT_AMOUNT");
  let payload;
  let payloadJson;
  try {
    payload = canonical(input.payload);
    payloadJson = JSON.stringify(payload);
  } catch (error) {
    return fail(error?.message || "INVALID_APPROVAL_PAYLOAD");
  }
  if (new TextEncoder().encode(payloadJson).byteLength > MAX_PAYLOAD_BYTES) return fail("APPROVAL_PAYLOAD_TOO_LARGE", 413);
  if (containsSensitiveInput(payloadJson)) return fail("SENSITIVE_APPROVAL_PAYLOAD_NOT_ALLOWED");

  const id = crypto.randomUUID();
  const payloadHash = await sha256Hex(payloadJson);
  const expiresAt = new Date(now + REQUEST_TTL_MS).toISOString();
  const createdAt = new Date(now).toISOString();
  try {
    const results = await db.batch([
      db.prepare(
        `INSERT INTO supra_approval_requests
          (id, requester_user_id, tenant_id, action, resource_id, payload_hash, payload_json,
           amount_cents, currency, reason, risk, required_approvals, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`
      ).bind(id, tenant.user_id, tenant.organization_id, input.action, input.resource_id,
        payloadHash, payloadJson, input.amount_cents ?? null, input.currency ?? null,
        input.reason.trim(), input.risk, input.required_approvals, expiresAt, createdAt),
      db.prepare(
        `INSERT INTO supra_approval_events
          (id, request_id, actor_user_id, actor_role, event_type, details_json, created_at)
         VALUES (?, ?, ?, ?, 'REQUESTED', ?, ?)`
      ).bind(crypto.randomUUID(), id, tenant.user_id, tenant.role,
        JSON.stringify({ action: input.action, resource_id: input.resource_id, payload_hash: payloadHash }),
        createdAt)
    ]);
    if (!results?.[0]?.success) return fail("APPROVAL_REQUEST_NOT_STORED", 503);
  } catch (_) {
    return fail("APPROVAL_REQUEST_NOT_STORED", 503);
  }
  return { ok: true, request: { id, status: "PENDING", action: input.action, resource_id: input.resource_id, payload_hash: payloadHash, required_approvals: input.required_approvals, expires_at: expiresAt } };
}

export async function voteNexusApproval(db, tenant, requestId, input, now = Date.now()) {
  if (!verifiedTenant(tenant, "nexus:approve")) return fail("INDEPENDENT_APPROVER_CONTEXT_REQUIRED", 403);
  if (!db?.batch || !db?.prepare) return fail("APPROVAL_DATABASE_UNAVAILABLE", 503);
  if (!ID.test(requestId || "") || !input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !["decision", "reason"].includes(key))) return fail("INVALID_APPROVAL_VOTE_SCHEMA");
  if (!["APPROVE", "REJECT"].includes(input.decision)) return fail("INVALID_APPROVAL_DECISION");
  if (typeof input.reason !== "string" || input.reason.trim().length < 5 || input.reason.trim().length > 500) return fail("INVALID_APPROVAL_VOTE_REASON");
  try {
    const existing = await db.prepare(
      `SELECT id, requester_user_id, tenant_id, status, expires_at, required_approvals
         FROM supra_approval_requests WHERE id = ? AND tenant_id = ? LIMIT 1`
    ).bind(requestId, tenant.organization_id).first();
    if (!existing) return fail("APPROVAL_REQUEST_NOT_FOUND", 404);
    if (existing.requester_user_id === tenant.user_id) return fail("SELF_APPROVAL_FORBIDDEN", 403);
    if (existing.status !== "PENDING" || Date.parse(existing.expires_at) <= now) return fail("APPROVAL_REQUEST_NOT_PENDING", 409);
    const priorVote = await db.prepare(
      "SELECT id FROM supra_approval_votes WHERE request_id = ? AND approver_user_id = ? LIMIT 1"
    ).bind(requestId, tenant.user_id).first();
    if (priorVote) return fail("APPROVAL_VOTE_ALREADY_RECORDED", 409);

    const createdAt = new Date(now).toISOString();
    const voteId = crypto.randomUUID();
    const results = await db.batch([
      db.prepare(
        `INSERT INTO supra_approval_votes
          (id, request_id, approver_user_id, approver_role, decision, reason, created_at)
         SELECT ?, r.id, ?, ?, ?, ?, ?
           FROM supra_approval_requests r
          WHERE r.id = ? AND r.tenant_id = ? AND r.status = 'PENDING'
            AND r.expires_at > ? AND r.requester_user_id <> ?
            AND NOT EXISTS (
              SELECT 1 FROM supra_approval_votes v
               WHERE v.request_id = r.id AND v.approver_user_id = ?
            )`
      ).bind(voteId, tenant.user_id, tenant.role, input.decision, input.reason.trim(), createdAt,
        requestId, tenant.organization_id, createdAt, tenant.user_id, tenant.user_id),
      db.prepare(
        `UPDATE supra_approval_requests
            SET status = CASE WHEN ? = 'REJECT' THEN 'REJECTED' ELSE 'APPROVED' END,
                approved_at = CASE WHEN ? = 'APPROVE' THEN ? ELSE approved_at END
          WHERE id = ? AND tenant_id = ? AND status = 'PENDING'
            AND EXISTS (
              SELECT 1 FROM supra_approval_votes
               WHERE request_id = ? AND approver_user_id = ? AND id = ?
                 AND decision = ?
            )
            AND (? = 'REJECT' OR
              (SELECT COUNT(*) FROM supra_approval_votes WHERE request_id = ? AND decision = 'APPROVE') >= required_approvals)`
      ).bind(input.decision, input.decision, createdAt, requestId, tenant.organization_id,
        requestId, tenant.user_id, voteId, input.decision, input.decision, requestId),
      db.prepare(
        `INSERT INTO supra_approval_events
          (id, request_id, actor_user_id, actor_role, event_type, details_json, created_at)
         SELECT ?, ?, ?, ?, 'VOTE_RECORDED', ?, ?
          WHERE EXISTS (
            SELECT 1 FROM supra_approval_votes
             WHERE request_id = ? AND approver_user_id = ? AND id = ?
          )`
      ).bind(crypto.randomUUID(), requestId, tenant.user_id, tenant.role,
        JSON.stringify({ decision: input.decision }), createdAt, requestId, tenant.user_id, voteId)
    ]);
    if (!results?.[0]?.success || !results?.[0]?.meta?.changes ||
        !results?.[1]?.success ||
        !results?.[2]?.success || results[2]?.meta?.changes !== 1) {
      return fail("APPROVAL_VOTE_NOT_RECORDED", 409);
    }
    const updated = await db.prepare(
      "SELECT id, status, approved_at, expires_at, required_approvals FROM supra_approval_requests WHERE id = ? AND tenant_id = ? LIMIT 1"
    ).bind(requestId, tenant.organization_id).first();
    return { ok: true, request: updated };
  } catch (_) {
    return fail("APPROVAL_VOTE_NOT_RECORDED", 503);
  }
}

export async function readNexusApprovalRequest(db, tenant, requestId) {
  if (!verifiedTenant(tenant, "nexus:execute")) return fail("VERIFIED_OWNER_CONTEXT_REQUIRED", 403);
  if (!ID.test(requestId || "") || !db?.prepare) return fail("INVALID_APPROVAL_REQUEST_ID");
  try {
    const request = await db.prepare(
      `SELECT id, requester_user_id, tenant_id, action, resource_id, payload_hash,
              amount_cents, currency, reason, risk, required_approvals, status,
              expires_at, created_at, approved_at
         FROM supra_approval_requests WHERE id = ? AND tenant_id = ? LIMIT 1`
    ).bind(requestId, tenant.organization_id).first();
    if (!request) return fail("APPROVAL_REQUEST_NOT_FOUND", 404);
    const votes = await db.prepare(
      `SELECT approver_user_id, approver_role, decision, reason, created_at
         FROM supra_approval_votes WHERE request_id = ? ORDER BY created_at ASC`
    ).bind(requestId).all();
    return { ok: true, request, votes: votes.results || [] };
  } catch (_) {
    return fail("APPROVAL_DATABASE_UNAVAILABLE", 503);
  }
}
