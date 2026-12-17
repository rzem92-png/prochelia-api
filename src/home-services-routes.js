import { buildHomeServicesAgentBriefing } from "./home-services-agent.js";
const MANAGER_ROLES = new Set(["OWNER", "ADMIN", "MANAGER"]);
const CLIENT_ROLES = new Set(["CLIENT", "MEMBER", "OWNER", "ADMIN", "MANAGER", "ENTREPRISE"]);

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function clean(value, max = 160) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isIsoDate(value) {
  return typeof value === "string" && value.length <= 40 &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

async function readBody(request) {
  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > 8192) {
    return { ok: false, response: reply({ ok: false, error: "BODY_TOO_LARGE" }, 413) };
  }
  let raw;
  try { raw = await request.text(); } catch {
    return { ok: false, response: reply({ ok: false, error: "INVALID_BODY" }, 400) };
  }
  if (new TextEncoder().encode(raw).byteLength > 8192) {
    return { ok: false, response: reply({ ok: false, error: "BODY_TOO_LARGE" }, 413) };
  }
  let body;
  try { body = JSON.parse(raw); } catch {
    return { ok: false, response: reply({ ok: false, error: "INVALID_JSON" }, 400) };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, response: reply({ ok: false, error: "INVALID_BODY" }, 400) };
  }
  return { ok: true, body };
}

function hasOnlyKeys(body, allowed) {
  return Object.keys(body).every((key) => allowed.has(key));
}

function notificationStatement(env, { recipientUserId, template, payload, onlyIfPreviousChange = false }) {
  const transitionGuard = onlyIfPreviousChange ? " AND changes()=1" : "";
  return env.DB.prepare(
    `INSERT INTO notification_outbox
      (id,channel,recipient_ref,template,payload_json,status)
     SELECT ?,'IN_APP',?,?,?,'PENDING' WHERE ? IS NOT NULL${transitionGuard}`
  ).bind(crypto.randomUUID(),recipientUserId ?? null,template,JSON.stringify(payload),recipientUserId ?? null);
}

function eventStatement(env, { organizationId, requestId, actorUserId, eventType, metadata = {} }) {
  return env.DB.prepare(
    `INSERT INTO home_service_events
      (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(crypto.randomUUID(), organizationId, requestId, actorUserId, eventType, JSON.stringify(metadata));
}

async function withTransientD1BusyRetry(operation) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const transientLock = /busy|locked/i.test(String(error?.message || error));
      if (!transientLock || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5 * (attempt + 1)));
    }
  }
  throw new Error("D1_RETRY_EXHAUSTED");
}

async function tenantAuth(request, env, resolveSession, resolveTenant, roles) {
  const auth = await withTransientD1BusyRetry(() => resolveSession(request, env));
  if (!auth?.user?.id) return { ok: false, response: reply({ ok: false, error: "UNAUTHENTICATED" }, 401) };
  const resolved = await withTransientD1BusyRetry(() => resolveTenant(request, env, auth));
  if (!resolved?.ok) return { ok: false, response: resolved?.response || reply({ ok: false, error: "TENANT_ACCESS_DENIED" }, 403) };
  if (!roles.has(resolved.tenant.role)) return { ok: false, response: reply({ ok: false, error: "FORBIDDEN" }, 403) };
  if (!env?.DB?.prepare || !env?.DB?.batch) return { ok: false, response: reply({ ok: false, error: "DATABASE_UNAVAILABLE" }, 503) };
  return { ok: true, auth, tenant: resolved.tenant };
}

async function createRequest(request, env, auth, tenant) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["service_code", "urgency", "requested_start_at", "requested_end_at", "idempotency_key"]))) {
    return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  }
  const serviceCode = clean(body.service_code, 80).toUpperCase();
  const urgency = clean(body.urgency || "NORMAL", 16).toUpperCase();
  const headerIdempotencyKey = request.headers.get("idempotency-key");
  const bodyIdempotencyKey = body.idempotency_key;
  if (headerIdempotencyKey !== null && bodyIdempotencyKey !== undefined &&
      (typeof bodyIdempotencyKey !== "string" || headerIdempotencyKey !== bodyIdempotencyKey)) {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_MISMATCH" }, 400);
  }
  const idempotencyKey = headerIdempotencyKey ?? bodyIdempotencyKey;
  const start = body.requested_start_at == null ? null : body.requested_start_at;
  const end = body.requested_end_at == null ? null : body.requested_end_at;
  if (!/^[A-Z0-9][A-Z0-9_-]{1,79}$/.test(serviceCode)) return reply({ ok: false, error: "SERVICE_CODE_INVALID" }, 400);
  if (!["LOW", "NORMAL", "HIGH", "EMERGENCY"].includes(urgency)) return reply({ ok: false, error: "URGENCY_INVALID" }, 400);
  if (idempotencyKey === undefined || idempotencyKey === null || idempotencyKey === "") return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{8,200}$/.test(idempotencyKey)) {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_INVALID" }, 400);
  }
  if (start !== null && !isIsoDate(start)) return reply({ ok: false, error: "REQUESTED_START_INVALID" }, 400);
  if (end !== null && !isIsoDate(end)) return reply({ ok: false, error: "REQUESTED_END_INVALID" }, 400);
  if (start && end && Date.parse(end) <= Date.parse(start)) return reply({ ok: false, error: "REQUESTED_WINDOW_INVALID" }, 400);

  try {
    const existing = await env.DB.prepare(
      `SELECT id, service_code, urgency, requested_start_at, requested_end_at, status
         FROM home_service_requests
        WHERE organization_id=? AND client_user_id=? AND idempotency_key=? LIMIT 1`
    ).bind(tenant.id, auth.user.id, idempotencyKey).first();
    if (existing) {
      const same = existing.service_code === serviceCode && existing.urgency === urgency &&
        (existing.requested_start_at || null) === start && (existing.requested_end_at || null) === end;
      return same
        ? reply({ ok: true, request: existing, idempotent_replay: true }, 200)
        : reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }

    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_requests
          (id, organization_id, client_user_id, service_code, requested_start_at, requested_end_at, urgency, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, tenant.id, auth.user.id, serviceCode, start, end, urgency, idempotencyKey),
      eventStatement(env, {
        organizationId: tenant.id, requestId: id, actorUserId: auth.user.id,
        eventType: "REQUEST_SUBMITTED", metadata: { service_code: serviceCode, urgency }
      })
    ]);
    const created = await env.DB.prepare(
      `SELECT id, organization_id, client_user_id, service_code, requested_start_at,
              requested_end_at, urgency, safety_review_status, status, created_at
         FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1`
    ).bind(tenant.id, id).first();
    if (!created) return reply({ ok: false, error: "REQUEST_CREATE_UNCONFIRMED" }, 503);
    return reply({ ok: true, request: created, idempotent_replay: false }, 201);
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_REQUEST_CREATE_FAILED" }, 409);
  }
}

async function listRequests(request, env, auth, tenant) {
  const privileged = MANAGER_ROLES.has(tenant.role);
  const sql = privileged
    ? `SELECT r.id,r.service_code,r.urgency,r.requested_start_at,r.requested_end_at,
              r.safety_review_status,r.status,r.created_at,
              (SELECT q.id FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_id,
              (SELECT q.status FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_status,
              (SELECT q.total_amount_minor FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_total_minor
         FROM home_service_requests r
        WHERE r.organization_id=?
        ORDER BY r.created_at DESC,r.id DESC LIMIT 100`
    : tenant.role === "INTERVENANT"
      ? `SELECT r.id,r.service_code,r.urgency,r.requested_start_at,r.requested_end_at,
                r.safety_review_status,r.status,r.created_at,
              (SELECT q.id FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_id,
              (SELECT q.status FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_status,
              (SELECT q.total_amount_minor FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_total_minor
           FROM home_service_requests r
          WHERE r.organization_id=? AND EXISTS (
            SELECT 1 FROM home_service_assignments a
             WHERE a.organization_id=r.organization_id AND a.request_id=r.id AND a.provider_user_id=?
               AND a.status IN ('PROPOSED','ACCEPTED')
          )
          ORDER BY r.created_at DESC,r.id DESC LIMIT 100`
      : `SELECT r.id,r.service_code,r.urgency,r.requested_start_at,r.requested_end_at,
                r.safety_review_status,r.status,r.created_at,
              (SELECT q.id FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_id,
              (SELECT q.status FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_status,
              (SELECT q.total_amount_minor FROM home_service_quotes q WHERE q.organization_id=r.organization_id AND q.request_id=r.id ORDER BY q.version DESC LIMIT 1) AS latest_quote_total_minor
           FROM home_service_requests r
          WHERE r.organization_id=? AND r.client_user_id=?
          ORDER BY r.created_at DESC,r.id DESC LIMIT 100`;
  try {
    const query = privileged ? env.DB.prepare(sql).bind(tenant.id)
      : env.DB.prepare(sql).bind(tenant.id, auth.user.id);
    const result = await query.all();
    return reply({ ok: true, requests: result?.results || [], total: result?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_REQUEST_LIST_FAILED" }, 503);
  }
}

async function listEligibleProviders(env, tenant, requestId) {
  try {
    const target = await env.DB.prepare(
      `SELECT id, service_code, status, safety_review_status
         FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1`
    ).bind(tenant.id, requestId).first();
    if (!target) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    if (target.status !== "ACCEPTED" || target.safety_review_status !== "CLEARED") {
      return reply({ ok: false, error: "REQUEST_NOT_READY_FOR_PROVIDER_MATCHING" }, 409);
    }
    const result = await env.DB.prepare(
      `WITH ranked_checks AS (
         SELECT c.organization_id,c.provider_user_id,c.check_type,c.scope_code,c.outcome,
                c.checked_at,c.expires_at,c.created_at,c.id,
                ROW_NUMBER() OVER (
                  PARTITION BY c.organization_id,c.provider_user_id,c.check_type,c.scope_code
                  ORDER BY COALESCE(c.checked_at,c.created_at) DESC,c.created_at DESC,c.id DESC
                ) AS rn
           FROM home_service_provider_checks c WHERE c.organization_id=?
       )
       SELECT m.user_id,u.first_name,u.last_name
         FROM organization_memberships m JOIN users u ON u.id=m.user_id
        WHERE m.organization_id=? AND m.status='ACTIVE' AND m.role='INTERVENANT'
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='SKILL' AND c.scope_code=? AND c.rn=1
            AND c.outcome='PASS' AND julianday(c.checked_at) IS NOT NULL AND julianday(c.checked_at)<=julianday('now') AND julianday(c.expires_at) IS NOT NULL AND julianday(c.expires_at)>julianday('now'))
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='INSURANCE' AND c.scope_code='*' AND c.rn=1
            AND c.outcome='PASS' AND julianday(c.checked_at) IS NOT NULL AND julianday(c.checked_at)<=julianday('now') AND julianday(c.expires_at) IS NOT NULL AND julianday(c.expires_at)>julianday('now'))
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='IDENTITY' AND c.scope_code='*' AND c.rn=1
            AND c.outcome='PASS' AND julianday(c.checked_at) IS NOT NULL AND julianday(c.checked_at)<=julianday('now') AND julianday(c.expires_at) IS NOT NULL AND julianday(c.expires_at)>julianday('now'))
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='RIGHT_TO_WORK' AND c.scope_code='*' AND c.rn=1
            AND c.outcome IN ('PASS','NOT_APPLICABLE') AND julianday(c.checked_at) IS NOT NULL AND julianday(c.checked_at)<=julianday('now') AND julianday(c.expires_at) IS NOT NULL AND julianday(c.expires_at)>julianday('now'))
        ORDER BY u.last_name COLLATE NOCASE,u.first_name COLLATE NOCASE,m.user_id LIMIT 50`
    ).bind(tenant.id, tenant.id, target.service_code).all();
    return reply({
      ok: true, request_id: requestId, service_code: target.service_code,
      matching_mode: "TENANT_AND_VERIFIED_SCOPE_ONLY",
      candidates: result?.results || [], total: result?.results?.length || 0,
      note: "Read-only preview: no assignment or provider notification is created."
    });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_PROVIDER_MATCHING_FAILED" }, 503);
  }
}

async function reviewSafety(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["decision"])) || !["CLEARED", "ESCALATED"].includes(body.decision)) {
    return reply({ ok: false, error: "SAFETY_DECISION_INVALID" }, 400);
  }
  try {
    const existing = await env.DB.prepare(
      "SELECT id,safety_review_status FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, requestId).first();
    if (!existing) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    if (existing.safety_review_status !== "PENDING") return reply({ ok: false, error: "SAFETY_REVIEW_ALREADY_FINAL" }, 409);
    const results = await env.DB.batch([
      env.DB.prepare(
        "UPDATE home_service_requests SET safety_review_status=?, safety_reviewed_by_user_id=?, updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND safety_review_status='PENDING'"
      ).bind(body.decision, auth.user.id, tenant.id, requestId),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
         SELECT ?, ?, ?, ?, ?, ? WHERE changes()=1`
      ).bind(crypto.randomUUID(), tenant.id, requestId, auth.user.id,
        "SAFETY_REVIEW_" + body.decision, JSON.stringify({ decision: body.decision }))
    ]);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1) {
      return reply({ ok: false, error: "SAFETY_REVIEW_STATE_CONFLICT" }, 409);
    }
    return reply({ ok: true, request_id: requestId, safety_review_status: body.decision });
  } catch {
    return reply({ ok: false, error: "SAFETY_REVIEW_FAILED" }, 409);
  }
}

async function qualifyRequest(env, auth, tenant, requestId) {
  try {
    const existing = await env.DB.prepare(
      "SELECT id,status,safety_review_status FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, requestId).first();
    if (!existing) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    if (existing.status !== "SUBMITTED") return reply({ ok: false, error: "REQUEST_NOT_SUBMITTED" }, 409);
    if (existing.safety_review_status !== "CLEARED") return reply({ ok: false, error: "SAFETY_REVIEW_REQUIRED" }, 409);
    const results = await env.DB.batch([
      env.DB.prepare(
        "UPDATE home_service_requests SET status='QUALIFYING',updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND status='SUBMITTED'"
      ).bind(tenant.id, requestId),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
         SELECT ?, ?, ?, ?, ?, ? WHERE changes()=1`
      ).bind(crypto.randomUUID(), tenant.id, requestId, auth.user.id,
        "REQUEST_QUALIFYING", JSON.stringify({}))
    ]);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1) {
      return reply({ ok: false, error: "REQUEST_QUALIFICATION_STATE_CONFLICT" }, 409);
    }
    return reply({ ok: true, request_id: requestId, status: "QUALIFYING" });
  } catch {
    return reply({ ok: false, error: "REQUEST_QUALIFICATION_FAILED" }, 409);
  }
}

async function createQuote(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["total_amount_minor", "provider_amount_minor", "platform_fee_minor", "valid_until", "idempotency_key"]))) {
    return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  }
  const headerIdempotencyKey = request.headers.get("idempotency-key");
  const bodyIdempotencyKey = body.idempotency_key;
  if (headerIdempotencyKey !== null && bodyIdempotencyKey !== undefined &&
      (typeof bodyIdempotencyKey !== "string" || headerIdempotencyKey !== bodyIdempotencyKey)) {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_MISMATCH" }, 400);
  }
  const idempotencyKey = headerIdempotencyKey ?? bodyIdempotencyKey;
  if (idempotencyKey === undefined || idempotencyKey === null || idempotencyKey === "") {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
  }
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{8,200}$/.test(idempotencyKey)) {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_INVALID" }, 400);
  }
  const total = body.total_amount_minor, provider = body.provider_amount_minor, fee = body.platform_fee_minor;
  if (![total, provider, fee].every(Number.isSafeInteger) || total < 0 || provider < 0 || fee < 0 || total !== provider + fee) {
    return reply({ ok: false, error: "QUOTE_AMOUNTS_INVALID" }, 400);
  }
  if (body.valid_until != null && !isIsoDate(body.valid_until)) return reply({ ok: false, error: "QUOTE_EXPIRY_INVALID" }, 400);
  try {
    const target = await env.DB.prepare(
      "SELECT id,status,safety_review_status FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, requestId).first();
    if (!target) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    if (target.status !== "QUALIFYING" || target.safety_review_status !== "CLEARED") {
      return reply({ ok: false, error: "REQUEST_NOT_READY_FOR_QUOTE" }, 409);
    }
    const prior = await env.DB.prepare(
      `SELECT id,version,total_amount_minor,provider_amount_minor,platform_fee_minor,valid_until,status
         FROM home_service_quotes WHERE organization_id=? AND request_id=? AND idempotency_key=? LIMIT 1`
    ).bind(tenant.id, requestId, idempotencyKey).first();
    if (prior) {
      const same = prior.total_amount_minor === total && prior.provider_amount_minor === provider &&
        prior.platform_fee_minor === fee && (prior.valid_until || null) === (body.valid_until || null);
      return same ? reply({ ok: true, quote: { id: prior.id, request_id: requestId, version: prior.version,
        currency: "EUR", total_amount_minor: total, provider_amount_minor: provider,
        platform_fee_minor: fee, status: prior.status }, idempotent_replay: true }) :
        reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }
    const versionRow = await env.DB.prepare(
      "SELECT COALESCE(MAX(version),0) AS version FROM home_service_quotes WHERE organization_id=? AND request_id=?"
    ).bind(tenant.id, requestId).first();
    const version = Number(versionRow?.version || 0) + 1;
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_quotes
          (id,organization_id,request_id,version,total_amount_minor,provider_amount_minor,platform_fee_minor,
           status,valid_until,idempotency_key,reviewed_by_user_id)
         VALUES (?,?,?,?,?,?,?,'DRAFT',?,?,?)`
      ).bind(id, tenant.id, requestId, version, total, provider, fee, body.valid_until || null, idempotencyKey, auth.user.id),
      eventStatement(env, {
        organizationId: tenant.id, requestId, actorUserId: auth.user.id,
        eventType: "QUOTE_DRAFTED", metadata: { quote_id: id, version, total_amount_minor: total }
      })
    ]);
    return reply({ ok: true, quote: { id, request_id: requestId, version, currency: "EUR", total_amount_minor: total, provider_amount_minor: provider, platform_fee_minor: fee, status: "DRAFT" } }, 201);
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_QUOTE_CREATE_FAILED" }, 409);
  }
}

async function issueQuote(env, auth, tenant, quoteId) {
  try {
    const quote = await env.DB.prepare(
      "SELECT id,request_id,status FROM home_service_quotes WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, quoteId).first();
    if (!quote) return reply({ ok: false, error: "HOME_SERVICE_QUOTE_NOT_FOUND" }, 404);
    if (quote.status !== "DRAFT") return reply({ ok: false, error: "QUOTE_NOT_DRAFT" }, 409);
    const requestRow = await env.DB.prepare(
      "SELECT id,status,safety_review_status FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, quote.request_id).first();
    if (!requestRow || requestRow.status !== "QUALIFYING" || requestRow.safety_review_status !== "CLEARED") {
      return reply({ ok: false, error: "REQUEST_NOT_READY_FOR_QUOTE" }, 409);
    }
    const results = await env.DB.batch([
      env.DB.prepare(
        "UPDATE home_service_quotes SET status='ISSUED',reviewed_by_user_id=? WHERE organization_id=? AND id=? AND status='DRAFT' AND EXISTS (SELECT 1 FROM home_service_requests WHERE organization_id=? AND id=? AND status='QUALIFYING')"
      ).bind(auth.user.id, tenant.id, quoteId, tenant.id, quote.request_id),
      env.DB.prepare(
        "UPDATE home_service_requests SET status='QUOTED',updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND status='QUALIFYING' AND changes()=1"
      ).bind(tenant.id, quote.request_id),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
         SELECT ?, ?, ?, ?, ?, ? WHERE changes()=1`
      ).bind(crypto.randomUUID(), tenant.id, quote.request_id, auth.user.id,
        "QUOTE_ISSUED", JSON.stringify({ quote_id: quoteId }))
    ]);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1 ||
        Number(results?.[1]?.meta?.changes ?? 0) !== 1) {
      return reply({ ok: false, error: "QUOTE_ISSUE_STATE_CONFLICT" }, 409);
    }
    return reply({ ok: true, quote_id: quoteId, status: "ISSUED", request_status: "QUOTED" });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_QUOTE_ISSUE_FAILED" }, 409);
  }
}

async function acceptQuote(env, auth, tenant, quoteId) {
  try {
    const quote = await env.DB.prepare(
      `SELECT q.id,q.request_id,q.status,r.client_user_id,r.status AS request_status,r.safety_review_status
         FROM home_service_quotes q
         JOIN home_service_requests r ON r.organization_id=q.organization_id AND r.id=q.request_id
        WHERE q.organization_id=? AND q.id=? LIMIT 1`
    ).bind(tenant.id, quoteId).first();
    if (!quote) return reply({ ok: false, error: "HOME_SERVICE_QUOTE_NOT_FOUND" }, 404);
    if (quote.client_user_id !== auth.user.id) return reply({ ok: false, error: "FORBIDDEN" }, 403);
    if (quote.status !== "ISSUED" || quote.request_status !== "QUOTED" || quote.safety_review_status !== "CLEARED") {
      return reply({ ok: false, error: "QUOTE_NOT_ACCEPTABLE" }, 409);
    }
    const results = await env.DB.batch([
      env.DB.prepare(
        "UPDATE home_service_quotes SET status='ACCEPTED',accepted_by_user_id=? WHERE organization_id=? AND id=? AND status='ISSUED' AND EXISTS (SELECT 1 FROM home_service_requests WHERE organization_id=? AND id=? AND status='QUOTED')"
      ).bind(auth.user.id, tenant.id, quoteId, tenant.id, quote.request_id),
      env.DB.prepare(
        "UPDATE home_service_requests SET status='ACCEPTED',updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND status='QUOTED' AND changes()=1"
      ).bind(tenant.id, quote.request_id),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
         SELECT ?, ?, ?, ?, ?, ? WHERE changes()=1`
      ).bind(crypto.randomUUID(), tenant.id, quote.request_id, auth.user.id,
        "QUOTE_ACCEPTED", JSON.stringify({ quote_id: quoteId }))
    ]);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1 ||
        Number(results?.[1]?.meta?.changes ?? 0) !== 1) {
      return reply({ ok: false, error: "QUOTE_ACCEPT_STATE_CONFLICT" }, 409);
    }
    return reply({ ok: true, quote_id: quoteId, status: "ACCEPTED", request_status: "ACCEPTED" });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_QUOTE_ACCEPT_FAILED" }, 409);
  }
}


async function listMyAvailability(env, auth, tenant) {
  try {
    const rows = await env.DB.prepare(
      `SELECT id,service_code,starts_at,ends_at,status,created_at
         FROM home_service_availability_slots
        WHERE organization_id=? AND provider_user_id=?
        ORDER BY starts_at ASC,id ASC LIMIT 100`
    ).bind(tenant.id, auth.user.id).all();
    return reply({ ok: true, slots: rows?.results || [], total: rows?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_AVAILABILITY_LIST_FAILED" }, 503);
  }
}

async function createAvailability(request, env, auth, tenant) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["service_code", "starts_at", "ends_at", "idempotency_key"]))) {
    return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  }
  const serviceCode = clean(body.service_code || "*", 80).toUpperCase();
  const start = body.starts_at, end = body.ends_at;
  const key = clean(request.headers.get("idempotency-key") || body.idempotency_key, 200);
  const now = Date.now();
  if (serviceCode !== "*" && !/^[A-Z0-9][A-Z0-9_-]{1,79}$/.test(serviceCode)) return reply({ ok: false, error: "SERVICE_CODE_INVALID" }, 400);
  if (!isIsoDate(start) || !isIsoDate(end) || Date.parse(end) <= Date.parse(start)) return reply({ ok: false, error: "AVAILABILITY_WINDOW_INVALID" }, 400);
  if (Date.parse(start) < now + 5 * 60 * 1000 || Date.parse(start) > now + 365 * 24 * 60 * 60 * 1000 ||
      Date.parse(end) - Date.parse(start) > 24 * 60 * 60 * 1000) {
    return reply({ ok: false, error: "AVAILABILITY_WINDOW_OUT_OF_RANGE" }, 400);
  }
  if (!key || key.length < 8) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
  try {
    const existing = await env.DB.prepare(
      `SELECT id,service_code,starts_at,ends_at,status FROM home_service_availability_slots
        WHERE organization_id=? AND provider_user_id=? AND idempotency_key=? LIMIT 1`
    ).bind(tenant.id, auth.user.id, key).first();
    if (existing) {
      const same = existing.service_code === serviceCode && existing.starts_at === start && existing.ends_at === end;
      return same ? reply({ ok: true, slot: existing, idempotent_replay: true }) :
        reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_availability_slots
          (id,organization_id,provider_user_id,service_code,starts_at,ends_at,idempotency_key)
         VALUES (?,?,?,?,?,?,?)`
      ).bind(id, tenant.id, auth.user.id, serviceCode, start, end, key)
    ]);
    const slot = await env.DB.prepare(
      `SELECT id,service_code,starts_at,ends_at,status,created_at
         FROM home_service_availability_slots WHERE organization_id=? AND id=? LIMIT 1`
    ).bind(tenant.id, id).first();
    return slot ? reply({ ok: true, slot, idempotent_replay: false }, 201) :
      reply({ ok: false, error: "AVAILABILITY_CREATE_UNCONFIRMED" }, 503);
  } catch (error) {
    const message = String(error?.message || "");
    return reply({ ok: false, error: message.includes("HOME_SERVICE_AVAILABILITY_OVERLAP") ? "AVAILABILITY_OVERLAP" : "HOME_SERVICE_AVAILABILITY_CREATE_FAILED" }, 409);
  }
}



async function listMyAssignments(env, auth, tenant) {
  try {
    const rows = await env.DB.prepare(
      `SELECT a.id,a.request_id,a.quote_id,a.availability_slot_id,a.status,a.proposed_at,a.responded_at,
              r.service_code,r.urgency,r.requested_start_at,r.requested_end_at
         FROM home_service_assignments a
         JOIN home_service_requests r
           ON r.organization_id=a.organization_id AND r.id=a.request_id
        WHERE a.organization_id=? AND a.provider_user_id=?
        ORDER BY a.proposed_at DESC,a.id DESC LIMIT 100`
    ).bind(tenant.id, auth.user.id).all();
    return reply({ ok: true, assignments: rows?.results || [], total: rows?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_ASSIGNMENT_LIST_FAILED" }, 503);
  }
}

async function cancelAvailability(env, auth, tenant, slotId) {
  try {
    const slot = await env.DB.prepare(
      "SELECT id,provider_user_id,status FROM home_service_availability_slots WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, slotId).first();
    if (!slot) return reply({ ok: false, error: "AVAILABILITY_SLOT_NOT_FOUND" }, 404);
    if (slot.provider_user_id !== auth.user.id) return reply({ ok: false, error: "FORBIDDEN" }, 403);
    if (slot.status !== "OPEN") return reply({ ok: false, error: "AVAILABILITY_SLOT_ALREADY_COMMITTED" }, 409);
    const result = await env.DB.prepare(
      "UPDATE home_service_availability_slots SET status='CANCELLED',updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=? AND provider_user_id=? AND status='OPEN'"
    ).bind(tenant.id, slotId, auth.user.id).run();
    if (Number(result?.meta?.changes || 0) !== 1) return reply({ ok: false, error: "AVAILABILITY_SLOT_STATE_CONFLICT" }, 409);
    return reply({ ok: true, slot_id: slotId, status: "CANCELLED" });
  } catch {
    return reply({ ok: false, error: "AVAILABILITY_SLOT_CANCEL_FAILED" }, 409);
  }
}


async function listProviderAvailability(env, tenant, requestId, providerId) {
  const candidatesResponse = await listEligibleProviders(env, tenant, requestId);
  if (!candidatesResponse.ok) return candidatesResponse;
  const candidatesBody = await candidatesResponse.json();
  if (!(candidatesBody.candidates || []).some((candidate) => candidate.user_id === providerId)) {
    return reply({ ok: false, error: "PROVIDER_NOT_ELIGIBLE" }, 409);
  }
  try {
    const target = await env.DB.prepare(
      `SELECT requested_start_at,requested_end_at,service_code
         FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1`
    ).bind(tenant.id, requestId).first();
    if (!target) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    const clauses = ["organization_id=?", "provider_user_id=?", "status='OPEN'", "julianday(starts_at)>julianday('now')", "(service_code='*' OR service_code=?)"];
    const values = [tenant.id, providerId, target.service_code];
    if (target.requested_start_at) { clauses.push("julianday(ends_at)>julianday(?)"); values.push(target.requested_start_at); }
    if (target.requested_end_at) { clauses.push("julianday(starts_at)<julianday(?)"); values.push(target.requested_end_at); }
    const rows = await env.DB.prepare(
      `SELECT id,service_code,starts_at,ends_at,status
         FROM home_service_availability_slots
        WHERE ${clauses.join(" AND ")}
        ORDER BY starts_at ASC,id ASC LIMIT 100`
    ).bind(...values).all();
    return reply({ ok: true, request_id: requestId, provider_user_id: providerId,
      slots: rows?.results || [], total: rows?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "PROVIDER_AVAILABILITY_LIST_FAILED" }, 503);
  }
}

async function proposeAssignment(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["provider_user_id", "availability_slot_id", "quote_id", "idempotency_key"]))) {
    return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  }
  const providerId = clean(body.provider_user_id, 128);
  const slotId = clean(body.availability_slot_id, 128);
  const quoteId = clean(body.quote_id, 128);
  const key = clean(request.headers.get("idempotency-key") || body.idempotency_key, 200);
  if (!providerId || !slotId || !quoteId || !key || key.length < 8) {
    return reply({ ok: false, error: "ASSIGNMENT_FIELDS_REQUIRED" }, 400);
  }
  try {
    const existing = await env.DB.prepare(
      `SELECT id,provider_user_id,availability_slot_id,quote_id,status
         FROM home_service_assignments WHERE organization_id=? AND request_id=? AND idempotency_key=? LIMIT 1`
    ).bind(tenant.id, requestId, key).first();
    if (existing) {
      const same = existing.provider_user_id === providerId && existing.availability_slot_id === slotId && existing.quote_id === quoteId;
      return same ? reply({ ok: true, assignment: existing, idempotent_replay: true }) :
        reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }
    const target = await env.DB.prepare(
      `SELECT r.id,r.service_code,r.status,r.safety_review_status,r.requested_start_at,r.requested_end_at,
              q.id AS accepted_quote_id,q.status AS quote_status
         FROM home_service_requests r
         JOIN home_service_quotes q ON q.organization_id=r.organization_id AND q.request_id=r.id
        WHERE r.organization_id=? AND r.id=? AND q.id=? LIMIT 1`
    ).bind(tenant.id, requestId, quoteId).first();
    if (!target) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_OR_QUOTE_NOT_FOUND" }, 404);
    if (target.status !== "ACCEPTED" || target.safety_review_status !== "CLEARED" || target.quote_status !== "ACCEPTED") {
      return reply({ ok: false, error: "REQUEST_AND_QUOTE_ACCEPTANCE_REQUIRED" }, 409);
    }
    const candidatesResponse = await listEligibleProviders(env, tenant, requestId);
    const candidatesBody = await candidatesResponse.json();
    if (!candidatesResponse.ok || !(candidatesBody.candidates || []).some((candidate) => candidate.user_id === providerId)) {
      return reply({ ok: false, error: "PROVIDER_NOT_ELIGIBLE" }, 409);
    }
    const slot = await env.DB.prepare(
      `SELECT id,service_code,starts_at,ends_at,status FROM home_service_availability_slots
        WHERE organization_id=? AND id=? AND provider_user_id=? LIMIT 1`
    ).bind(tenant.id, slotId, providerId).first();
    if (!slot || slot.status !== "OPEN" || (slot.service_code !== "*" && slot.service_code !== target.service_code)) {
      return reply({ ok: false, error: "AVAILABILITY_SLOT_NOT_OPEN_OR_COMPATIBLE" }, 409);
    }
    if (target.requested_start_at && Date.parse(slot.ends_at) <= Date.parse(target.requested_start_at)) {
      return reply({ ok: false, error: "AVAILABILITY_DOES_NOT_MATCH_REQUEST" }, 409);
    }
    if (target.requested_end_at && Date.parse(slot.starts_at) >= Date.parse(target.requested_end_at)) {
      return reply({ ok: false, error: "AVAILABILITY_DOES_NOT_MATCH_REQUEST" }, 409);
    }
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_assignments
          (id,organization_id,request_id,quote_id,provider_user_id,availability_slot_id,
           proposed_by_user_id,idempotency_key)
         VALUES (?,?,?,?,?,?,?,?)`
      ).bind(id, tenant.id, requestId, quoteId, providerId, slotId, auth.user.id, key),
      eventStatement(env, { organizationId: tenant.id, requestId, actorUserId: auth.user.id,
        eventType: "ASSIGNMENT_PROPOSED", metadata: { assignment_id: id, provider_user_id: providerId, availability_slot_id: slotId } })
    ]);
    return reply({ ok: true, assignment: { id, request_id: requestId, provider_user_id: providerId,
      availability_slot_id: slotId, quote_id: quoteId, status: "PROPOSED" } }, 201);
  } catch (error) {
    const message = String(error?.message || "");
    return reply({ ok: false, error: message.includes("HOME_SERVICE_ASSIGNMENT_PROPOSAL_INVALID") ? "ASSIGNMENT_PROPOSAL_INVALID" : "HOME_SERVICE_ASSIGNMENT_PROPOSAL_FAILED" }, 409);
  }
}

async function respondToAssignment(request, env, auth, tenant, assignmentId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["decision"])) || !["ACCEPTED", "DECLINED"].includes(body.decision)) {
    return reply({ ok: false, error: "ASSIGNMENT_DECISION_INVALID" }, 400);
  }
  try {
    const assignment = await env.DB.prepare(
      `SELECT id,request_id,provider_user_id,status FROM home_service_assignments
        WHERE organization_id=? AND id=? LIMIT 1`
    ).bind(tenant.id, assignmentId).first();
    if (!assignment) return reply({ ok: false, error: "ASSIGNMENT_NOT_FOUND" }, 404);
    if (assignment.provider_user_id !== auth.user.id) return reply({ ok: false, error: "FORBIDDEN" }, 403);
    if (assignment.status !== "PROPOSED") return reply({ ok: false, error: "ASSIGNMENT_NOT_AWAITING_RESPONSE" }, 409);
    const results = await env.DB.batch([
      env.DB.prepare(
        `UPDATE home_service_assignments SET status=?,responded_at=CURRENT_TIMESTAMP,
          responded_by_user_id=? WHERE organization_id=? AND id=? AND provider_user_id=? AND status='PROPOSED'
         RETURNING id,status,responded_by_user_id`
      ).bind(body.decision, auth.user.id, tenant.id, assignmentId, auth.user.id),
      env.DB.prepare(
        `INSERT INTO home_service_events (id,organization_id,request_id,actor_user_id,event_type,metadata_json)
         SELECT ?,?,?,?, ?, ? WHERE changes()=1`
      ).bind(crypto.randomUUID(), tenant.id, assignment.request_id, auth.user.id,
        body.decision === "ACCEPTED" ? "ASSIGNMENT_ACCEPTED" : "ASSIGNMENT_DECLINED",
        JSON.stringify({ assignment_id: assignmentId }))
    ]);
    if (!Array.isArray(results?.[0]?.results) || results[0].results.length !== 1) {
      return reply({ ok: false, error: "ASSIGNMENT_RESPONSE_STATE_CONFLICT" }, 409);
    }
    const updated = await env.DB.prepare(
      "SELECT id,status,responded_at,responded_by_user_id FROM home_service_assignments WHERE organization_id=? AND id=? AND provider_user_id=? LIMIT 1"
    ).bind(tenant.id, assignmentId, auth.user.id).first();
    if (!updated || updated.status !== body.decision || updated.responded_by_user_id !== auth.user.id) return reply({ ok: false, error: "ASSIGNMENT_RESPONSE_STATE_CONFLICT" }, 409);
    return reply({ ok: true, assignment: updated });
  } catch (error) {
    const message = String(error?.message || "");
    return reply({ ok: false, error: message.includes("HOME_SERVICE_PROVIDER_NOT_ELIGIBLE") ? "PROVIDER_NOT_ELIGIBLE" : "ASSIGNMENT_RESPONSE_FAILED" }, 409);
  }
}

async function scheduleVisit(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["assignment_id"]))) return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  const assignmentId = clean(body.assignment_id, 128);
  if (!assignmentId) return reply({ ok: false, error: "ASSIGNMENT_ID_REQUIRED" }, 400);
  try {
    const assignment = await env.DB.prepare(
      `SELECT a.id,a.request_id,a.provider_user_id,a.status,a.availability_slot_id,
              s.starts_at,s.ends_at,s.status AS slot_status,r.client_user_id,r.status AS request_status
         FROM home_service_assignments a
         JOIN home_service_availability_slots s
           ON s.organization_id=a.organization_id AND s.id=a.availability_slot_id
         JOIN home_service_requests r
           ON r.organization_id=a.organization_id AND r.id=a.request_id
        WHERE a.organization_id=? AND a.request_id=? AND a.id=? LIMIT 1`
    ).bind(tenant.id, requestId, assignmentId).first();
    if (!assignment) return reply({ ok: false, error: "ASSIGNMENT_NOT_FOUND" }, 404);
    if (assignment.status !== "ACCEPTED" || assignment.slot_status !== "BOOKED") {
      return reply({ ok: false, error: "ACCEPTED_BOOKED_ASSIGNMENT_REQUIRED" }, 409);
    }
    const existing = await env.DB.prepare(
      "SELECT id,status,scheduled_start_at,scheduled_end_at FROM home_service_visits WHERE organization_id=? AND assignment_id=? LIMIT 1"
    ).bind(tenant.id, assignmentId).first();
    if (existing) return reply({ ok: true, visit: existing, idempotent_replay: true });
    if (assignment.request_status !== "ACCEPTED") {
      return reply({ ok: false, error: "REQUEST_NOT_SCHEDULABLE" }, 409);
    }
    const id = crypto.randomUUID();
    const batchResults = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_visits
          (id,organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at)
         SELECT ?,?,?,?,?,?
          WHERE EXISTS (
            SELECT 1 FROM home_service_assignments a
            JOIN home_service_availability_slots s
              ON s.organization_id=a.organization_id AND s.id=a.availability_slot_id
            JOIN home_service_requests r
              ON r.organization_id=a.organization_id AND r.id=a.request_id
            WHERE a.organization_id=? AND a.id=? AND a.request_id=?
              AND a.status='ACCEPTED' AND s.status='BOOKED' AND r.status='ACCEPTED'
          )
          AND NOT EXISTS (
            SELECT 1 FROM home_service_visits WHERE organization_id=? AND assignment_id=?
          )`
      ).bind(id, tenant.id, requestId, assignmentId, assignment.starts_at, assignment.ends_at,
        tenant.id, assignmentId, requestId, tenant.id, assignmentId),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id,organization_id,request_id,actor_user_id,event_type,metadata_json)
         SELECT ?,?,?,?,?,? WHERE changes()=1`
      ).bind(crypto.randomUUID(), tenant.id, requestId, auth.user.id, "VISIT_SCHEDULED",
        JSON.stringify({ visit_id: id, assignment_id: assignmentId }))
      ,
      notificationStatement(env, { recipientUserId: assignment.provider_user_id,
        template: "HOME_SERVICE_VISIT_SCHEDULED",
        payload: { organization_id: tenant.id, request_id: requestId, visit_id: id, status: "SCHEDULED" },
        onlyIfPreviousChange: true }),
      notificationStatement(env, { recipientUserId: assignment.client_user_id,
        template: "HOME_SERVICE_VISIT_SCHEDULED",
        payload: { organization_id: tenant.id, request_id: requestId, visit_id: id, status: "SCHEDULED" },
        onlyIfPreviousChange: true })
    ]);
    if (Number(batchResults?.[0]?.meta?.changes ?? 0) !== 1) {
      const existingAfterRace = await env.DB.prepare(
        "SELECT id,status,scheduled_start_at,scheduled_end_at FROM home_service_visits WHERE organization_id=? AND assignment_id=? LIMIT 1"
      ).bind(tenant.id, assignmentId).first();
      if (existingAfterRace) return reply({ ok: true, visit: existingAfterRace, idempotent_replay: true });
      return reply({ ok: false, error: "VISIT_SCHEDULE_STATE_CONFLICT" }, 409);
    }
    const visit = await env.DB.prepare(
      "SELECT id,status,scheduled_start_at,scheduled_end_at FROM home_service_visits WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, id).first();
    return visit ? reply({ ok: true, visit, idempotent_replay: false }, 201)
      : reply({ ok: false, error: "VISIT_CREATE_UNCONFIRMED" }, 503);
  } catch {
    try {
      const existing = await env.DB.prepare(
        "SELECT id,status,scheduled_start_at,scheduled_end_at FROM home_service_visits WHERE organization_id=? AND assignment_id=? LIMIT 1"
      ).bind(tenant.id, assignmentId).first();
      if (existing) return reply({ ok: true, visit: existing, idempotent_replay: true });
    } catch {}
    return reply({ ok: false, error: "VISIT_SCHEDULE_FAILED" }, 409);
  }
}

async function updateVisitStatus(request, env, auth, tenant, visitId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["status", "idempotency_key"])) ||
      !["PROVIDER_ON_SITE", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"].includes(body.status)) {
    return reply({ ok: false, error: "VISIT_STATUS_INVALID" }, 400);
  }

  const headerIdempotencyKey = request.headers.get("idempotency-key");
  const bodyIdempotencyKey = body.idempotency_key;
  if (headerIdempotencyKey !== null && bodyIdempotencyKey !== undefined &&
      (typeof bodyIdempotencyKey !== "string" || headerIdempotencyKey !== bodyIdempotencyKey)) {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_MISMATCH" }, 400);
  }
  const idempotencyKey = headerIdempotencyKey ?? bodyIdempotencyKey;
  if (idempotencyKey === undefined || idempotencyKey === null || idempotencyKey === "") {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
  }
  if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{8,200}$/.test(idempotencyKey)) {
    return reply({ ok: false, error: "IDEMPOTENCY_KEY_INVALID" }, 400);
  }

  let requestHash;
  try {
    const digest = await crypto.subtle.digest(
      "SHA-256", new TextEncoder().encode(JSON.stringify({ status: body.status }))
    );
    requestHash = [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return reply({ ok: false, error: "IDEMPOTENCY_HASH_UNAVAILABLE", retryable: true }, 503);
  }

  const readIdempotencyResult = async () => {
    const existing = await env.DB.prepare(
      `SELECT request_hash,response_json
         FROM home_service_visit_idempotency
        WHERE organization_id=? AND actor_user_id=? AND operation='VISIT_STATUS'
          AND resource_id=? AND idempotency_key=? LIMIT 1`
    ).bind(tenant.id, auth.user.id, visitId, idempotencyKey).first();
    if (!existing) return null;
    if (existing.request_hash !== requestHash) {
      return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }
    let stored;
    try { stored = JSON.parse(existing.response_json); } catch {
      return reply({ ok: false, error: "IDEMPOTENCY_RESULT_INVALID", retryable: false }, 503);
    }
    if (!stored || typeof stored !== "object" || !stored.visit || stored.visit.id !== visitId) {
      return reply({ ok: false, error: "IDEMPOTENCY_RESULT_INVALID", retryable: false }, 503);
    }
    return reply({ ...stored, ok: true, idempotent_replay: true });
  };

  const loadVisit = () => env.DB.prepare(
    `SELECT v.id,v.request_id,v.assignment_id,v.status,a.provider_user_id,r.client_user_id,r.status AS request_status
       FROM home_service_visits v
       JOIN home_service_assignments a
         ON a.organization_id=v.organization_id AND a.id=v.assignment_id
       JOIN home_service_requests r
         ON r.organization_id=v.organization_id AND r.id=v.request_id
      WHERE v.organization_id=? AND v.id=? LIMIT 1`
  ).bind(tenant.id, visitId).first();
  let visit;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      visit = await loadVisit();
      break;
    } catch (error) {
      const transientLock = /busy|locked/i.test(String(error?.message || error));
      if (!transientLock || attempt === 2) {
        return reply({ ok: false, error: "VISIT_STATE_READ_FAILED", retryable: transientLock }, transientLock ? 503 : 500);
      }
      await new Promise((resolve) => setTimeout(resolve, 5 * (attempt + 1)));
    }
  }
  if (!visit) return reply({ ok: false, error: "VISIT_NOT_FOUND" }, 404);
  const manager = MANAGER_ROLES.has(tenant.role);
  if (manager) {
    if (!["CANCELLED", "NO_SHOW"].includes(body.status)) return reply({ ok: false, error: "MANAGER_VISIT_TRANSITION_DENIED" }, 403);
  } else if (tenant.role !== "INTERVENANT" || visit.provider_user_id !== auth.user.id) {
    return reply({ ok: false, error: "FORBIDDEN" }, 403);
  }
  // Replay only after confirming the caller still has access to this visit.
  // The second lookup closes the race with a concurrent identical request.
  try {
    const replay = await readIdempotencyResult();
    if (replay) return replay;
  } catch {
    return reply({ ok: false, error: "IDEMPOTENCY_LOOKUP_FAILED", retryable: true }, 503);
  }
  const allowed = {
    SCHEDULED: manager ? ["CANCELLED", "NO_SHOW"] : ["PROVIDER_ON_SITE"],
    PROVIDER_ON_SITE: manager ? ["CANCELLED"] : ["IN_PROGRESS"],
    IN_PROGRESS: manager ? ["CANCELLED"] : ["COMPLETED"]
  };
  if (!(allowed[visit.status] || []).includes(body.status)) return reply({ ok: false, error: "VISIT_STATUS_TRANSITION_INVALID" }, 409);
  if (["PROVIDER_ON_SITE", "IN_PROGRESS"].includes(body.status) && visit.request_status !== "SCHEDULED") {
    return reply({ ok: false, error: "REQUEST_NOT_IN_SCHEDULED_STATE" }, 409);
  }
  if (body.status === "COMPLETED" && visit.request_status !== "IN_PROGRESS") {
    return reply({ ok: false, error: "REQUEST_NOT_IN_PROGRESS" }, 409);
  }
  if (visit.request_status === "DISPUTED" && !["CANCELLED", "NO_SHOW"].includes(body.status)) {
    return reply({ ok: false, error: "REQUEST_DISPUTED" }, 409);
  }

  const stamp = body.status === "PROVIDER_ON_SITE" || body.status === "IN_PROGRESS" ? "started_at"
    : body.status === "COMPLETED" ? "completed_at" : null;
  const sql = stamp
    ? `UPDATE home_service_visits SET status=?,${stamp}=COALESCE(${stamp},CURRENT_TIMESTAMP) WHERE organization_id=? AND id=? AND status=?`
    : "UPDATE home_service_visits SET status=? WHERE organization_id=? AND id=? AND status=?";
  try {
    const batchResults = await env.DB.batch([
      env.DB.prepare(sql).bind(body.status, tenant.id, visitId, visit.status),
      env.DB.prepare(
        `INSERT INTO home_service_visit_idempotency
          (id,organization_id,actor_user_id,operation,resource_id,idempotency_key,request_hash,response_json)
         SELECT ?,?,?,?,?,?,?,json_object(
           'ok',1,
           'visit',json_object('id',v.id,'status',v.status,'started_at',v.started_at,'completed_at',v.completed_at)
         )
           FROM home_service_visits v
          WHERE changes()=1 AND v.organization_id=? AND v.id=? AND v.status=?`
      ).bind(crypto.randomUUID(), tenant.id, auth.user.id, "VISIT_STATUS", visitId,
        idempotencyKey, requestHash, tenant.id, visitId, body.status),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id,organization_id,request_id,actor_user_id,event_type,metadata_json)
         SELECT ?,?,?,?,?,? WHERE changes()=1 AND EXISTS (
           SELECT 1 FROM home_service_visits
            WHERE organization_id=? AND id=? AND status=?
         )`
      ).bind(crypto.randomUUID(), tenant.id, visit.request_id, auth.user.id, "VISIT_" + body.status,
        JSON.stringify({ visit_id: visitId }), tenant.id, visitId, body.status),
      notificationStatement(env, {
        recipientUserId: tenant.role === "INTERVENANT" ? visit.client_user_id : visit.provider_user_id,
        template: "HOME_SERVICE_VISIT_STATUS_UPDATED",
        payload: { organization_id: tenant.id, request_id: visit.request_id, visit_id: visitId, status: body.status },
        onlyIfPreviousChange: true
      })
    ]);

    if (Number(batchResults?.[0]?.meta?.changes ?? 0) !== 1) {
      const replay = await readIdempotencyResult();
      if (replay) return replay;
      return reply({ ok: false, error: "VISIT_STATE_CONFLICT" }, 409);
    }

    const updated = await env.DB.prepare(
      "SELECT id,status,started_at,completed_at FROM home_service_visits WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, visitId).first();
    if (!updated || updated.status !== body.status) {
      const replay = await readIdempotencyResult();
      if (replay) return replay;
      return reply({ ok: false, error: "VISIT_STATE_CONFLICT", retryable: true }, 503);
    }
    return reply({ ok: true, visit: updated, idempotent_replay: false });
  } catch {
    // A lost response can happen after D1 committed. The journal is the source
    // of truth for deciding whether this is a replay or a retryable failure.
    try {
      const replay = await readIdempotencyResult();
      if (replay) return replay;
    } catch {}
    return reply({ ok: false, error: "VISIT_STATUS_UPDATE_FAILED", retryable: true }, 503);
  }
}

async function listRequestVisits(env, auth, tenant, requestId) {
  try {
    const requestRow = await env.DB.prepare(
      `SELECT r.id,r.client_user_id,
              EXISTS (SELECT 1 FROM home_service_assignments a
                       WHERE a.organization_id=r.organization_id AND a.request_id=r.id
                         AND a.provider_user_id=? AND a.status='ACCEPTED') AS assigned_to_actor
         FROM home_service_requests r WHERE r.organization_id=? AND r.id=? LIMIT 1`
    ).bind(auth.user.id, tenant.id, requestId).first();
    if (!requestRow) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    const manager = MANAGER_ROLES.has(tenant.role);
    if (!manager && CLIENT_ROLES.has(tenant.role) && requestRow.client_user_id !== auth.user.id) {
      return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    }
    if (tenant.role === "INTERVENANT" && Number(requestRow.assigned_to_actor) !== 1) {
      return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    }
    const providerClause = tenant.role === "INTERVENANT"
      ? "AND EXISTS (SELECT 1 FROM home_service_assignments a WHERE a.organization_id=v.organization_id AND a.id=v.assignment_id AND a.provider_user_id=?)"
      : "";
    if (!manager && !CLIENT_ROLES.has(tenant.role) && tenant.role !== "INTERVENANT") {
      return reply({ ok: false, error: "FORBIDDEN" }, 403);
    }
    const values = [tenant.id, requestId];
    if (providerClause) values.push(auth.user.id);
    const rows = await env.DB.prepare(
      `SELECT v.id,v.assignment_id,v.scheduled_start_at,v.scheduled_end_at,v.status,
              v.started_at,v.completed_at,v.created_at
         FROM home_service_visits v
        WHERE v.organization_id=? AND v.request_id=? ${providerClause}
        ORDER BY v.scheduled_start_at ASC,v.id ASC LIMIT 100`
    ).bind(...values).all();
    return reply({ ok: true, request_id: requestId, visits: rows?.results || [], total: rows?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "VISIT_LIST_FAILED" }, 503);
  }
}

async function listRequestAssignments(env, tenant, requestId) {
  try {
    const rows = await env.DB.prepare(
      `SELECT a.id,a.provider_user_id,a.availability_slot_id,a.status,a.proposed_at,a.responded_at,
              s.starts_at,s.ends_at
         FROM home_service_assignments a
         LEFT JOIN home_service_availability_slots s
           ON s.organization_id=a.organization_id AND s.id=a.availability_slot_id
        WHERE a.organization_id=? AND a.request_id=?
        ORDER BY a.proposed_at DESC,a.id DESC LIMIT 20`
    ).bind(tenant.id, requestId).all();
    return reply({ ok: true, request_id: requestId, assignments: rows?.results || [], total: rows?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "REQUEST_ASSIGNMENT_LIST_FAILED" }, 503);
  }
}

const MAX_HOME_SERVICE_EVIDENCE_BYTES = 8 * 1024 * 1024;

async function getVisitAccess(env, tenant, auth, visitId) {
  try {
    const row = await env.DB.prepare(
      `SELECT v.id,v.organization_id,v.request_id,v.assignment_id,v.status,
              a.provider_user_id,r.client_user_id
         FROM home_service_visits v
         JOIN home_service_assignments a
           ON a.organization_id=v.organization_id AND a.id=v.assignment_id
         JOIN home_service_requests r
           ON r.organization_id=v.organization_id AND r.id=v.request_id
        WHERE v.organization_id=? AND v.id=? LIMIT 1`
    ).bind(tenant.id, visitId).first();
    if (!row) return { ok: false, response: reply({ ok: false, error: "VISIT_NOT_FOUND" }, 404) };
    const manager = MANAGER_ROLES.has(tenant.role);
    const client = CLIENT_ROLES.has(tenant.role) && row.client_user_id === auth.user.id;
    const provider = tenant.role === "INTERVENANT" && row.provider_user_id === auth.user.id;
    if (!manager && !client && !provider) return { ok: false, response: reply({ ok: false, error: "VISIT_NOT_FOUND" }, 404) };
    return { ok: true, row, manager, client, provider };
  } catch {
    return { ok: false, response: reply({ ok: false, error: "VISIT_ACCESS_CHECK_FAILED" }, 503) };
  }
}

async function setVisitEvidenceConsent(request, env, auth, tenant, visitId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  if (!hasOnlyKeys(parsed.body, new Set(["action"])) ||
      !["GRANTED", "REVOKED"].includes(parsed.body.action)) {
    return reply({ ok: false, error: "CONSENT_ACTION_INVALID" }, 400);
  }
  const access = await getVisitAccess(env, tenant, auth, visitId);
  if (!access.ok) return access.response;
  if (!access.client) return reply({ ok: false, error: "CLIENT_CONSENT_REQUIRED" }, 403);
  if (["CANCELLED", "NO_SHOW"].includes(access.row.status)) {
    return reply({ ok: false, error: "VISIT_NOT_ACTIVE" }, 409);
  }
  const id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_visit_evidence_consents
          (id,organization_id,request_id,visit_id,actor_user_id,action,scope)
         VALUES (?,?,?,?,?,?,'VISUAL_EVIDENCE')`
      ).bind(id, tenant.id, access.row.request_id, visitId, auth.user.id, parsed.body.action),
      eventStatement(env, { organizationId: tenant.id, requestId: access.row.request_id,
        actorUserId: auth.user.id, eventType: "VISUAL_EVIDENCE_CONSENT_" + parsed.body.action,
        metadata: { visit_id: visitId, consent_id: id, scope: "VISUAL_EVIDENCE" } })
    ]);
    return reply({ ok: true, consent: { id, visit_id: visitId, action: parsed.body.action, scope: "VISUAL_EVIDENCE" } }, 201);
  } catch {
    return reply({ ok: false, error: "CONSENT_RECORD_FAILED" }, 409);
  }
}

async function readEvidenceBytes(request) {
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_HOME_SERVICE_EVIDENCE_BYTES)) {
    return { ok: false, response: reply({ ok: false, error: "EVIDENCE_TOO_LARGE" }, 413) };
  }
  if (!request.body) return { ok: false, response: reply({ ok: false, error: "EVIDENCE_BODY_REQUIRED" }, 400) };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_HOME_SERVICE_EVIDENCE_BYTES) {
        await reader.cancel();
        return { ok: false, response: reply({ ok: false, error: "EVIDENCE_TOO_LARGE" }, 413) };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, response: reply({ ok: false, error: "EVIDENCE_READ_FAILED" }, 400) };
  }
  if (!total) return { ok: false, response: reply({ ok: false, error: "EVIDENCE_EMPTY" }, 400) };
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { ok: true, bytes };
}

function validEvidencePayload(bytes, contentType) {
  if (contentType === "image/png") {
    return bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  }
  if (contentType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  }
  if (contentType === "application/pdf") {
    return bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0,5)) === "%PDF-";
  }
  if (contentType === "text/plain") {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return !text.includes("\u0000");
    } catch { return false; }
  }
  return false;
}

async function uploadVisitEvidence(request, env, auth, tenant, visitId) {
  const bucket = env.HOME_SERVICE_EVIDENCE_BUCKET;
  if (!bucket?.put || !bucket?.delete) return reply({ ok: false, error: "EVIDENCE_STORAGE_UNAVAILABLE" }, 503);
  const access = await getVisitAccess(env, tenant, auth, visitId);
  if (!access.ok) return access.response;
  if (["CANCELLED", "NO_SHOW"].includes(access.row.status)) return reply({ ok: false, error: "VISIT_NOT_ACTIVE" }, 409);
  const evidenceType = clean(request.headers.get("x-evidence-type"), 32).toUpperCase();
  const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const validTypes = new Set(["BEFORE", "AFTER", "PROVIDER_NOTE", "OTHER", "CLIENT_CONFIRMATION"]);
  if (!validTypes.has(evidenceType)) return reply({ ok: false, error: "EVIDENCE_TYPE_INVALID" }, 400);
  if (evidenceType === "PROVIDER_NOTE" && (!access.provider || contentType !== "text/plain")) {
    return reply({ ok: false, error: "PROVIDER_NOTE_PROVIDER_TEXT_ONLY" }, 403);
  }
  if (evidenceType === "CLIENT_CONFIRMATION" && (!access.client || !["text/plain", "application/pdf"].includes(contentType))) {
    return reply({ ok: false, error: "CLIENT_CONFIRMATION_CLIENT_ONLY" }, 403);
  }
  if (["BEFORE", "AFTER"].includes(evidenceType) && (!access.provider || !["image/jpeg", "image/png"].includes(contentType))) {
    return reply({ ok: false, error: "VISUAL_EVIDENCE_PROVIDER_IMAGE_ONLY" }, 403);
  }
  if (evidenceType === "OTHER" && (!access.provider && !access.manager || !["application/pdf", "text/plain"].includes(contentType))) {
    return reply({ ok: false, error: "OTHER_EVIDENCE_NOT_ALLOWED" }, 403);
  }
  if (evidenceType === "BEFORE" && !["SCHEDULED", "PROVIDER_ON_SITE", "IN_PROGRESS"].includes(access.row.status)) {
    return reply({ ok: false, error: "BEFORE_EVIDENCE_WINDOW_CLOSED" }, 409);
  }
  if (evidenceType === "AFTER" && !["IN_PROGRESS", "COMPLETED"].includes(access.row.status)) {
    return reply({ ok: false, error: "AFTER_EVIDENCE_NOT_READY" }, 409);
  }
  const needsConsent = ["BEFORE", "AFTER"].includes(evidenceType);
  let consent = null;
  if (needsConsent) {
    try {
      consent = await env.DB.prepare(
        `SELECT id,action,created_at FROM home_service_visit_evidence_consents
          WHERE organization_id=? AND visit_id=? AND scope='VISUAL_EVIDENCE'
          ORDER BY rowid DESC LIMIT 1`
      ).bind(tenant.id, visitId).first();
    } catch {
      return reply({ ok: false, error: "VISUAL_EVIDENCE_CONSENT_CHECK_FAILED" }, 503);
    }
    if (consent?.action !== "GRANTED") return reply({ ok: false, error: "VISUAL_EVIDENCE_CONSENT_REQUIRED" }, 403);
  }
  const payload = await readEvidenceBytes(request);
  if (!payload.ok) return payload.response;
  if (!validEvidencePayload(payload.bytes, contentType)) return reply({ ok: false, error: "EVIDENCE_CONTENT_MISMATCH" }, 415);
  const digest = await crypto.subtle.digest("SHA-256", payload.bytes);
  const sha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  const id = crypto.randomUUID();
  const key = "home-services/evidence/" + crypto.randomUUID();
  try {
    await bucket.put(key, payload.bytes, {
      httpMetadata: { contentType, cacheControl: "private, no-store" },
      customMetadata: { organizationId: tenant.id, requestId: access.row.request_id, visitId, evidenceId: id, sha256 }
    });
    const insert = needsConsent
      ? env.DB.prepare(
          `INSERT INTO home_service_evidence
            (id,organization_id,request_id,visit_id,submitted_by_user_id,evidence_type,object_key,consent_recorded_at,content_type,byte_size,sha256)
           SELECT ?,?,?,?,?,?,?,?,?,?,?
            WHERE EXISTS (
              SELECT 1 FROM home_service_visit_evidence_consents c
               WHERE c.organization_id=? AND c.visit_id=? AND c.id=? AND c.action='GRANTED'
                 AND c.scope='VISUAL_EVIDENCE'
                 AND NOT EXISTS (
                   SELECT 1 FROM home_service_visit_evidence_consents n
                    WHERE n.organization_id=c.organization_id AND n.visit_id=c.visit_id
                      AND n.scope=c.scope
                      AND n.rowid>c.rowid
                 )
            )`
        ).bind(id,tenant.id,access.row.request_id,visitId,auth.user.id,evidenceType,key,consent.created_at,contentType,payload.bytes.byteLength,sha256,tenant.id,visitId,consent.id)
      : env.DB.prepare(
          `INSERT INTO home_service_evidence
            (id,organization_id,request_id,visit_id,submitted_by_user_id,evidence_type,object_key,content_type,byte_size,sha256)
           VALUES (?,?,?,?,?,?,?,?,?,?)`
        ).bind(id,tenant.id,access.row.request_id,visitId,auth.user.id,evidenceType,key,contentType,payload.bytes.byteLength,sha256);
    const audit = env.DB.prepare(
      `INSERT INTO home_service_events
        (id,organization_id,request_id,actor_user_id,event_type,metadata_json)
       SELECT ?,?,?,?,?,? WHERE EXISTS (
         SELECT 1 FROM home_service_evidence WHERE organization_id=? AND id=?
       )`
    ).bind(crypto.randomUUID(),tenant.id,access.row.request_id,auth.user.id,"VISIT_EVIDENCE_UPLOADED",
      JSON.stringify({ visit_id: visitId, evidence_id: id, evidence_type: evidenceType, content_type: contentType, byte_size: payload.bytes.byteLength }),
      tenant.id,id);
    const results = await env.DB.batch([insert,audit]);
    if (Number(results?.[0]?.meta?.changes ?? 0) !== 1) {
      await bucket.delete(key);
      return reply({ ok: false, error: "VISUAL_EVIDENCE_CONSENT_REVOKED" }, 409);
    }
    return reply({ ok: true, evidence: { id, visit_id: visitId, evidence_type: evidenceType, content_type: contentType, byte_size: payload.bytes.byteLength, sha256 } }, 201);
  } catch {
    try { await bucket.delete(key); } catch {}
    return reply({ ok: false, error: "EVIDENCE_UPLOAD_FAILED" }, 503);
  }
}

async function listVisitEvidence(env, auth, tenant, visitId) {
  const access = await getVisitAccess(env, tenant, auth, visitId);
  if (!access.ok) return access.response;
  try {
    const rows = await env.DB.prepare(
      `SELECT id,evidence_type,content_type,byte_size,sha256,created_at
         FROM home_service_evidence
        WHERE organization_id=? AND visit_id=? ORDER BY created_at ASC,id ASC LIMIT 100`
    ).bind(tenant.id,visitId).all();
    return reply({ ok: true, visit_id: visitId, evidence: rows?.results || [], total: rows?.results?.length || 0 });
  } catch {
    return reply({ ok: false, error: "EVIDENCE_LIST_FAILED" }, 503);
  }
}

async function downloadVisitEvidence(env, auth, tenant, evidenceId) {
  const bucket = env.HOME_SERVICE_EVIDENCE_BUCKET;
  if (!bucket?.get) return reply({ ok: false, error: "EVIDENCE_STORAGE_UNAVAILABLE" }, 503);
  try {
    const row = await env.DB.prepare(
      `SELECT e.id,e.visit_id,e.request_id,e.object_key,e.content_type,e.evidence_type,
              v.status,a.provider_user_id,r.client_user_id
         FROM home_service_evidence e
         JOIN home_service_visits v ON v.organization_id=e.organization_id AND v.id=e.visit_id
         JOIN home_service_assignments a ON a.organization_id=v.organization_id AND a.id=v.assignment_id
         JOIN home_service_requests r ON r.organization_id=v.organization_id AND r.id=v.request_id
        WHERE e.organization_id=? AND e.id=? LIMIT 1`
    ).bind(tenant.id,evidenceId).first();
    if (!row) return reply({ ok: false, error: "EVIDENCE_NOT_FOUND" }, 404);
    const manager = MANAGER_ROLES.has(tenant.role);
    const client = CLIENT_ROLES.has(tenant.role) && row.client_user_id===auth.user.id;
    const provider = tenant.role==="INTERVENANT" && row.provider_user_id===auth.user.id;
    if (!manager && !client && !provider) return reply({ ok: false, error: "EVIDENCE_NOT_FOUND" }, 404);
    if (provider && ["BEFORE","AFTER"].includes(row.evidence_type)) {
      const consent = await env.DB.prepare(
        `SELECT action FROM home_service_visit_evidence_consents
          WHERE organization_id=? AND visit_id=? AND scope='VISUAL_EVIDENCE'
          ORDER BY rowid DESC LIMIT 1`
      ).bind(tenant.id,row.visit_id).first();
      if (consent?.action !== "GRANTED") return reply({ ok: false, error: "VISUAL_EVIDENCE_ACCESS_REVOKED" }, 403);
    }
    const object = await bucket.get(row.object_key);
    if (!object?.body) return reply({ ok: false, error: "EVIDENCE_OBJECT_NOT_FOUND" }, 404);
    const metadata = object.customMetadata || {};
    if (metadata.organizationId !== tenant.id || metadata.requestId !== row.request_id ||
        metadata.visitId !== row.visit_id || metadata.evidenceId !== row.id ||
        (row.sha256 && metadata.sha256 !== row.sha256)) {
      return reply({ ok: false, error: "EVIDENCE_OBJECT_INTEGRITY_MISMATCH" }, 409);
    }
    return new Response(object.body, {
      status: 200,
      headers: {
        "content-type": row.content_type,
        "content-disposition": `attachment; filename="home-service-evidence-${row.id}"`,
        "cache-control": "private, no-store, max-age=0",
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox"
      }
    });
  } catch {
    return reply({ ok: false, error: "EVIDENCE_DOWNLOAD_FAILED" }, 503);
  }
}

async function getVisitEvidenceConsent(env, auth, tenant, visitId) {
  const access = await getVisitAccess(env, tenant, auth, visitId);
  if (!access.ok) return access.response;
  try {
    const row = await env.DB.prepare(
      `SELECT action,created_at FROM home_service_visit_evidence_consents
        WHERE organization_id=? AND visit_id=? AND scope='VISUAL_EVIDENCE'
        ORDER BY rowid DESC LIMIT 1`
    ).bind(tenant.id,visitId).first();
    return reply({ ok: true, visit_id: visitId,
      consent: { status: row?.action || "NOT_GRANTED", recorded_at: row?.created_at || null } });
  } catch {
    return reply({ ok: false, error: "CONSENT_STATUS_FAILED" }, 503);
  }
}

async function getDisputeRequestAccess(env, auth, tenant, requestId) {
  const row = await env.DB.prepare(
    `SELECT r.id,r.status,r.client_user_id,
            EXISTS (SELECT 1 FROM home_service_assignments a
                     WHERE a.organization_id=r.organization_id AND a.request_id=r.id
                       AND a.provider_user_id=? AND a.status='ACCEPTED') AS assigned_to_actor,
            (SELECT a.provider_user_id FROM home_service_assignments a
              WHERE a.organization_id=r.organization_id AND a.request_id=r.id AND a.status='ACCEPTED'
              ORDER BY a.accepted_at DESC,a.id DESC LIMIT 1) AS assigned_provider_user_id
       FROM home_service_requests r
      WHERE r.organization_id=? AND r.id=? LIMIT 1`
  ).bind(auth.user.id,tenant.id,requestId).first();
  if (!row) return { ok: false, response: reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404) };
  const manager = MANAGER_ROLES.has(tenant.role);
  const client = CLIENT_ROLES.has(tenant.role) && row.client_user_id === auth.user.id;
  const provider = tenant.role === "INTERVENANT" && Number(row.assigned_to_actor) === 1;
  if (!manager && !client && !provider) return { ok: false, response: reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404) };
  return { ok: true, row, manager, client, provider };
}

async function openHomeServiceDispute(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  if (!hasOnlyKeys(parsed.body,new Set(["category"])) ||
      !["QUALITY","SAFETY","NO_SHOW","DAMAGE","BILLING","OTHER"].includes(parsed.body.category)) {
    return reply({ ok: false, error: "DISPUTE_CATEGORY_INVALID" }, 400);
  }
  if (MANAGER_ROLES.has(tenant.role)) return reply({ ok: false, error: "REQUEST_PARTICIPANT_REQUIRED" }, 403);
  const access = await getDisputeRequestAccess(env,auth,tenant,requestId);
  if (!access.ok) return access.response;
  if (!access.client && !access.provider) return reply({ ok: false, error: "REQUEST_PARTICIPANT_REQUIRED" }, 403);
  if (!["ACCEPTED","SCHEDULED","IN_PROGRESS","COMPLETED"].includes(access.row.status)) {
    return reply({ ok: false, error: "REQUEST_NOT_DISPUTABLE" }, 409);
  }
  const id=crypto.randomUUID();
  try {
    const results=await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_disputes
          (id,organization_id,request_id,opened_by_user_id,category)
         SELECT ?,?,?,?,? WHERE EXISTS (
           SELECT 1 FROM home_service_requests
            WHERE organization_id=? AND id=? AND status IN ('ACCEPTED','SCHEDULED','IN_PROGRESS','COMPLETED')
         )`
      ).bind(id,tenant.id,requestId,auth.user.id,parsed.body.category,tenant.id,requestId),
      env.DB.prepare(
        `UPDATE home_service_requests SET status='DISPUTED'
          WHERE organization_id=? AND id=? AND status IN ('ACCEPTED','SCHEDULED','IN_PROGRESS','COMPLETED')
            AND EXISTS (SELECT 1 FROM home_service_disputes WHERE organization_id=? AND id=?)`
      ).bind(tenant.id,requestId,tenant.id,id),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id,organization_id,request_id,actor_user_id,event_type,metadata_json)
         SELECT ?,?,?,?,?,? WHERE changes()=1`
      ).bind(crypto.randomUUID(),tenant.id,requestId,auth.user.id,"DISPUTE_OPENED",
        JSON.stringify({dispute_id:id,category:parsed.body.category}))
      ,
      notificationStatement(env, {
        recipientUserId: access.client ? access.row.assigned_provider_user_id : access.row.client_user_id,
        template: "HOME_SERVICE_DISPUTE_OPENED",
        payload: { organization_id: tenant.id, request_id: requestId, dispute_id: id, category: parsed.body.category },
        onlyIfPreviousChange: true
      })
    ]);
    if(Number(results?.[0]?.meta?.changes ?? 0)!==1) return reply({ok:false,error:"ACTIVE_DISPUTE_EXISTS_OR_REQUEST_STATE_CHANGED"},409);
    const dispute=await env.DB.prepare(
      "SELECT id,category,status,created_at,updated_at FROM home_service_disputes WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id,id).first();
    return dispute?reply({ok:true,dispute},201):reply({ok:false,error:"DISPUTE_CREATE_UNCONFIRMED"},503);
  } catch {
    return reply({ok:false,error:"DISPUTE_OPEN_FAILED"},409);
  }
}

async function listHomeServiceDisputes(env,auth,tenant,requestId) {
  const access=await getDisputeRequestAccess(env,auth,tenant,requestId);
  if(!access.ok) return access.response;
  try {
    const rows=await env.DB.prepare(
      `SELECT id,category,status,created_at,updated_at
         FROM home_service_disputes WHERE organization_id=? AND request_id=?
        ORDER BY created_at DESC,id DESC LIMIT 50`
    ).bind(tenant.id,requestId).all();
    return reply({ok:true,request_id:requestId,request_status:access.row.status,disputes:rows?.results||[],total:rows?.results?.length||0});
  } catch {
    return reply({ok:false,error:"DISPUTE_LIST_FAILED"},503);
  }
}

async function updateHomeServiceDispute(request,env,auth,tenant,disputeId) {
  const parsed=await readBody(request);
  if(!parsed.ok) return parsed.response;
  if(!hasOnlyKeys(parsed.body,new Set(["status"])) ||
     !["INVESTIGATING","RESOLVED","CLOSED"].includes(parsed.body.status)) {
    return reply({ok:false,error:"DISPUTE_STATUS_INVALID"},400);
  }
  if(!MANAGER_ROLES.has(tenant.role)) return reply({ok:false,error:"FORBIDDEN"},403);
  try {
    const current=await env.DB.prepare(
      "SELECT id,request_id,opened_by_user_id,status FROM home_service_disputes WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id,disputeId).first();
    if(!current) return reply({ok:false,error:"DISPUTE_NOT_FOUND"},404);
    const allowed={
      OPEN:["INVESTIGATING","RESOLVED","CLOSED"],
      INVESTIGATING:["RESOLVED","CLOSED"],
      RESOLVED:["CLOSED"]
    };
    if(!(allowed[current.status]||[]).includes(parsed.body.status)) return reply({ok:false,error:"DISPUTE_STATUS_TRANSITION_INVALID"},409);
    const results=await env.DB.batch([
      env.DB.prepare(
        "UPDATE home_service_disputes SET status=? WHERE organization_id=? AND id=? AND status=?"
      ).bind(parsed.body.status,tenant.id,disputeId,current.status),
      env.DB.prepare(
        `INSERT INTO home_service_events
          (id,organization_id,request_id,actor_user_id,event_type,metadata_json)
         SELECT ?,?,?,?,?,? WHERE changes()=1`
      ).bind(crypto.randomUUID(),tenant.id,current.request_id,auth.user.id,"DISPUTE_"+parsed.body.status,
        JSON.stringify({dispute_id:disputeId}))
      ,
      notificationStatement(env, {
        recipientUserId: current.opened_by_user_id,
        template: "HOME_SERVICE_DISPUTE_STATUS_UPDATED",
        payload: { organization_id: tenant.id, request_id: current.request_id, dispute_id: disputeId, status: parsed.body.status },
        onlyIfPreviousChange: true
      })
    ]);
    if(Number(results?.[0]?.meta?.changes ?? 0)!==1) return reply({ok:false,error:"DISPUTE_STATE_CONFLICT"},409);
    const updated=await env.DB.prepare(
      "SELECT id,category,status,created_at,updated_at FROM home_service_disputes WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id,disputeId).first();
    return updated?reply({ok:true,dispute:updated}):reply({ok:false,error:"DISPUTE_UPDATE_UNCONFIRMED"},503);
  } catch {
    return reply({ok:false,error:"DISPUTE_UPDATE_FAILED"},409);
  }
}

async function getHomeServicesAgentBriefing(env,tenant) {
  try {
    const [requests,assignments,visits,disputes]=await Promise.all([
      env.DB.prepare(
        `SELECT id,status,safety_review_status FROM home_service_requests
          WHERE organization_id=? ORDER BY created_at DESC,id DESC LIMIT 200`
      ).bind(tenant.id).all(),
      env.DB.prepare(
        `SELECT request_id,status FROM home_service_assignments
          WHERE organization_id=? AND status IN ('PROPOSED','ACCEPTED')`
      ).bind(tenant.id).all(),
      env.DB.prepare(
        `SELECT request_id,status,scheduled_start_at FROM home_service_visits
          WHERE organization_id=? AND status NOT IN ('CANCELLED','NO_SHOW')
          ORDER BY scheduled_start_at DESC,id DESC`
      ).bind(tenant.id).all(),
      env.DB.prepare(
        `SELECT request_id,status FROM home_service_disputes
          WHERE organization_id=? AND status IN ('OPEN','INVESTIGATING')`
      ).bind(tenant.id).all()
    ]);
    return reply(buildHomeServicesAgentBriefing({
      requests:requests?.results||[],assignments:assignments?.results||[],
      visits:visits?.results||[],disputes:disputes?.results||[],actorRole:tenant.role
    }));
  } catch {
    return reply({ok:false,error:"HOSA_BRIEFING_UNAVAILABLE",agent_id:"HOSA",supervisor_agent_id:"NEXUS_SUPRA",execution_allowed:false},503);
  }
}

export async function handleHomeServicesRoute(request, env, resolveSession, resolveTenant) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/home-services/")) return null;
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method;

  if (path === "/api/home-services/agent/briefing" && method === "GET") {
    const context = await tenantAuth(request,env,resolveSession,resolveTenant,MANAGER_ROLES);
    return context.ok ? getHomeServicesAgentBriefing(env,context.tenant) : context.response;
  }
  if (path === "/api/home-services/requests" && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, "INTERVENANT"]));
    return context.ok ? listRequests(request, env, context.auth, context.tenant) : context.response;
  }
  if (path === "/api/home-services/requests" && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, CLIENT_ROLES);
    return context.ok ? createRequest(request, env, context.auth, context.tenant) : context.response;
  }

  if (path === "/api/home-services/me/assignments" && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? listMyAssignments(env, context.auth, context.tenant) : context.response;
  }
  if (path === "/api/home-services/me/availability" && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? listMyAvailability(env, context.auth, context.tenant) : context.response;
  }
  if (path === "/api/home-services/me/availability" && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? createAvailability(request, env, context.auth, context.tenant) : context.response;
  }
  const availabilityCancelMatch = path.match(/^\/api\/home-services\/me\/availability\/([^/]+)\/cancel$/);
  if (availabilityCancelMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? cancelAvailability(env, context.auth, context.tenant, decodeURIComponent(availabilityCancelMatch[1])) : context.response;
  }
  const providerAvailabilityMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/providers\/([^/]+)\/availability$/);
  if (providerAvailabilityMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok
      ? listProviderAvailability(env, context.tenant, decodeURIComponent(providerAvailabilityMatch[1]), decodeURIComponent(providerAvailabilityMatch[2]))
      : context.response;
  }
  const disputeListMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/disputes$/);
  if (disputeListMatch && method === "GET") {
    const context = await tenantAuth(request,env,resolveSession,resolveTenant,new Set([...CLIENT_ROLES,"INTERVENANT"]));
    return context.ok?listHomeServiceDisputes(env,context.auth,context.tenant,decodeURIComponent(disputeListMatch[1])):context.response;
  }
  if (disputeListMatch && method === "POST") {
    const context = await tenantAuth(request,env,resolveSession,resolveTenant,new Set([...CLIENT_ROLES,"INTERVENANT"]));
    return context.ok?openHomeServiceDispute(request,env,context.auth,context.tenant,decodeURIComponent(disputeListMatch[1])):context.response;
  }
  const disputeStatusMatch = path.match(/^\/api\/home-services\/disputes\/([^/]+)\/status$/);
  if (disputeStatusMatch && method === "POST") {
    const context = await tenantAuth(request,env,resolveSession,resolveTenant,MANAGER_ROLES);
    return context.ok?updateHomeServiceDispute(request,env,context.auth,context.tenant,decodeURIComponent(disputeStatusMatch[1])):context.response;
  }
  const visitConsentMatch = path.match(/^\/api\/home-services\/visits\/([^/]+)\/evidence-consent$/);
  if (visitConsentMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, "INTERVENANT"]));
    return context.ok ? getVisitEvidenceConsent(env, context.auth, context.tenant, decodeURIComponent(visitConsentMatch[1])) : context.response;
  }
  if (visitConsentMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, CLIENT_ROLES);
    return context.ok ? setVisitEvidenceConsent(request, env, context.auth, context.tenant, decodeURIComponent(visitConsentMatch[1])) : context.response;
  }
  const visitEvidenceMatch = path.match(/^\/api\/home-services\/visits\/([^/]+)\/evidence$/);
  if (visitEvidenceMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, "INTERVENANT"]));
    return context.ok ? uploadVisitEvidence(request, env, context.auth, context.tenant, decodeURIComponent(visitEvidenceMatch[1])) : context.response;
  }
  if (visitEvidenceMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, "INTERVENANT"]));
    return context.ok ? listVisitEvidence(env, context.auth, context.tenant, decodeURIComponent(visitEvidenceMatch[1])) : context.response;
  }
  const evidenceDownloadMatch = path.match(/^\/api\/home-services\/evidence\/([^/]+)\/content$/);
  if (evidenceDownloadMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, "INTERVENANT"]));
    return context.ok ? downloadVisitEvidence(env, context.auth, context.tenant, decodeURIComponent(evidenceDownloadMatch[1])) : context.response;
  }
  const visitListMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/visits$/);
  if (visitListMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, "INTERVENANT"]));
    return context.ok ? listRequestVisits(env, context.auth, context.tenant, decodeURIComponent(visitListMatch[1])) : context.response;
  }
  const visitCreateMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/visits$/);
  if (visitCreateMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? scheduleVisit(request, env, context.auth, context.tenant, decodeURIComponent(visitCreateMatch[1])) : context.response;
  }
  const visitStatusMatch = path.match(/^\/api\/home-services\/visits\/([^/]+)\/status$/);
  if (visitStatusMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...MANAGER_ROLES, "INTERVENANT"]));
    return context.ok ? updateVisitStatus(request, env, context.auth, context.tenant, decodeURIComponent(visitStatusMatch[1])) : context.response;
  }
  const assignmentListMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/assignments$/);
  if (assignmentListMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? listRequestAssignments(env, context.tenant, decodeURIComponent(assignmentListMatch[1])) : context.response;
  }
  const assignmentCreateMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/assignments$/);
  if (assignmentCreateMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? proposeAssignment(request, env, context.auth, context.tenant, decodeURIComponent(assignmentCreateMatch[1])) : context.response;
  }
  const assignmentRespondMatch = path.match(/^\/api\/home-services\/assignments\/([^/]+)\/respond$/);
  if (assignmentRespondMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? respondToAssignment(request, env, context.auth, context.tenant, decodeURIComponent(assignmentRespondMatch[1])) : context.response;
  }

  const candidatesMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/candidates$/);
  if (candidatesMatch && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? listEligibleProviders(env, context.tenant, decodeURIComponent(candidatesMatch[1])) : context.response;
  }

  const safetyMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/safety-review$/);
  if (safetyMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? reviewSafety(request, env, context.auth, context.tenant, decodeURIComponent(safetyMatch[1])) : context.response;
  }
  const qualifyMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/qualify$/);
  if (qualifyMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? qualifyRequest(env, context.auth, context.tenant, decodeURIComponent(qualifyMatch[1])) : context.response;
  }
  const quoteCreateMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/quotes$/);
  if (quoteCreateMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? createQuote(request, env, context.auth, context.tenant, decodeURIComponent(quoteCreateMatch[1])) : context.response;
  }
  const quoteIssueMatch = path.match(/^\/api\/home-services\/quotes\/([^/]+)\/issue$/);
  if (quoteIssueMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? issueQuote(env, context.auth, context.tenant, decodeURIComponent(quoteIssueMatch[1])) : context.response;
  }
  const quoteAcceptMatch = path.match(/^\/api\/home-services\/quotes\/([^/]+)\/accept$/);
  if (quoteAcceptMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, CLIENT_ROLES);
    return context.ok ? acceptQuote(env, context.auth, context.tenant, decodeURIComponent(quoteAcceptMatch[1])) : context.response;
  }
  if (path.startsWith("/api/home-services/")) {
    return reply({ ok: false, error: "NOT_FOUND" }, 404);
  }
  return null;
}
