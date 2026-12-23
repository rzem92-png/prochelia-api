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

function eventStatement(env, { organizationId, requestId, actorUserId, eventType, metadata = {} }) {
  return env.DB.prepare(
    `INSERT INTO home_service_events
      (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(crypto.randomUUID(), organizationId, requestId, actorUserId, eventType, JSON.stringify(metadata));
}

function transitionEventStatement(env, { organizationId, requestId, actorUserId, eventType, transitionToken, metadata = {} }) {
  return env.DB.prepare(
    `INSERT INTO home_service_events
      (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
     SELECT ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM home_service_requests
         WHERE organization_id=? AND id=? AND transition_token=?
      )`
  ).bind(
    crypto.randomUUID(), organizationId, requestId, actorUserId, eventType, JSON.stringify(metadata),
    organizationId, requestId, transitionToken
  );
}

function transitionBatchSucceeded(results, expectedStatements) {
  return Array.isArray(results) && results.length >= expectedStatements &&
    results.slice(0, expectedStatements).every(result =>
      result?.success !== false && Number(result?.meta?.changes) === 1
    );
}

async function runGuardedTransitionBatch(env, statements, expectedStatements) {
  try {
    const results = await env.DB.batch(statements);
    return transitionBatchSucceeded(results, expectedStatements);
  } catch (error) {
    const message = String(error?.message || "");
    if (/(busy|locked|unique constraint|constraint failed)/i.test(message)) return false;
    throw error;
  }
}

function assignmentTransitionEventStatement(env, { organizationId, requestId, assignmentId, actorUserId, eventType, transitionToken }) {
  return env.DB.prepare(
    `INSERT INTO home_service_events
      (id, organization_id, request_id, actor_user_id, event_type, metadata_json)
     SELECT ?, ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM home_service_assignments
         WHERE organization_id=? AND id=? AND request_id=? AND transition_token=?
      )`
  ).bind(
    crypto.randomUUID(), organizationId, requestId, actorUserId, eventType,
    JSON.stringify({ assignment_id: assignmentId }),
    organizationId, assignmentId, requestId, transitionToken
  );
}

async function tenantAuth(request, env, resolveSession, resolveTenant, roles) {
  const auth = await resolveSession(request, env);
  if (!auth?.user?.id) return { ok: false, response: reply({ ok: false, error: "UNAUTHENTICATED" }, 401) };
  const resolved = await resolveTenant(request, env, auth);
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
  const idempotencyKey = clean(request.headers.get("idempotency-key") || body.idempotency_key, 200);
  const start = body.requested_start_at == null ? null : body.requested_start_at;
  const end = body.requested_end_at == null ? null : body.requested_end_at;
  if (!/^[A-Z0-9][A-Z0-9_-]{1,79}$/.test(serviceCode)) return reply({ ok: false, error: "SERVICE_CODE_INVALID" }, 400);
  if (!["LOW", "NORMAL", "HIGH", "EMERGENCY"].includes(urgency)) return reply({ ok: false, error: "URGENCY_INVALID" }, 400);
  if (!idempotencyKey || idempotencyKey.length < 8) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);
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
              r.safety_review_status,r.status,r.created_at
         FROM home_service_requests r
        WHERE r.organization_id=?
        ORDER BY r.created_at DESC,r.id DESC LIMIT 100`
    : tenant.role === "INTERVENANT"
      ? `SELECT r.id,r.service_code,r.urgency,r.requested_start_at,r.requested_end_at,
                r.safety_review_status,r.status,r.created_at
           FROM home_service_requests r
          WHERE r.organization_id=? AND EXISTS (
            SELECT 1 FROM home_service_assignments a
             WHERE a.organization_id=r.organization_id AND a.request_id=r.id AND a.provider_user_id=?
          )
          ORDER BY r.created_at DESC,r.id DESC LIMIT 100`
      : `SELECT r.id,r.service_code,r.urgency,r.requested_start_at,r.requested_end_at,
                r.safety_review_status,r.status,r.created_at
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
            AND c.outcome='PASS' AND c.checked_at IS NOT NULL AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='INSURANCE' AND c.scope_code='*' AND c.rn=1
            AND c.outcome='PASS' AND c.checked_at IS NOT NULL AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='IDENTITY' AND c.scope_code='*' AND c.rn=1
            AND c.outcome='PASS' AND c.checked_at IS NOT NULL AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
          AND EXISTS (SELECT 1 FROM ranked_checks c WHERE c.organization_id=m.organization_id
            AND c.provider_user_id=m.user_id AND c.check_type='RIGHT_TO_WORK' AND c.scope_code='*' AND c.rn=1
            AND c.outcome IN ('PASS','NOT_APPLICABLE') AND c.checked_at IS NOT NULL AND c.expires_at IS NOT NULL AND date(c.expires_at)>=date('now'))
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
    const transitionToken = crypto.randomUUID();
    const committed = await runGuardedTransitionBatch(env, [
      env.DB.prepare(
        "UPDATE home_service_requests SET safety_review_status=?, safety_reviewed_by_user_id=?, updated_at=CURRENT_TIMESTAMP, transition_token=? WHERE organization_id=? AND id=? AND safety_review_status='PENDING'"
      ).bind(body.decision, auth.user.id, transitionToken, tenant.id, requestId),
      transitionEventStatement(env, {
        organizationId: tenant.id, requestId, actorUserId: auth.user.id,
        eventType: "SAFETY_REVIEW_" + body.decision, transitionToken
      })
    ], 2);
    if (!committed) return reply({ ok: false, error: "SAFETY_REVIEW_ALREADY_FINAL" }, 409);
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
    const transitionToken = crypto.randomUUID();
    const committed = await runGuardedTransitionBatch(env, [
      env.DB.prepare(
        "UPDATE home_service_requests SET status='QUALIFYING',updated_at=CURRENT_TIMESTAMP,transition_token=? WHERE organization_id=? AND id=? AND status='SUBMITTED' AND safety_review_status='CLEARED'"
      ).bind(transitionToken, tenant.id, requestId),
      transitionEventStatement(env, {
        organizationId: tenant.id, requestId, actorUserId: auth.user.id,
        eventType: "REQUEST_QUALIFYING", transitionToken
      })
    ], 2);
    if (!committed) return reply({ ok: false, error: "REQUEST_NOT_SUBMITTED" }, 409);
    return reply({ ok: true, request_id: requestId, status: "QUALIFYING" });
  } catch {
    return reply({ ok: false, error: "REQUEST_QUALIFICATION_FAILED" }, 409);
  }
}

async function createQuote(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["total_amount_minor", "provider_amount_minor", "platform_fee_minor", "valid_until"]))) {
    return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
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
    const versionRow = await env.DB.prepare(
      "SELECT COALESCE(MAX(version),0) AS version FROM home_service_quotes WHERE organization_id=? AND request_id=?"
    ).bind(tenant.id, requestId).first();
    const version = Number(versionRow?.version || 0) + 1;
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_quotes
          (id,organization_id,request_id,version,total_amount_minor,provider_amount_minor,platform_fee_minor,
           status,valid_until,reviewed_by_user_id)
         VALUES (?,?,?,?,?,?,?,'DRAFT',?,?)`
      ).bind(id, tenant.id, requestId, version, total, provider, fee, body.valid_until || null, auth.user.id),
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
    const transitionToken = crypto.randomUUID();
    const committed = await runGuardedTransitionBatch(env, [
      env.DB.prepare(
        `UPDATE home_service_quotes SET status='ISSUED',reviewed_by_user_id=?,transition_token=?
          WHERE organization_id=? AND id=? AND status='DRAFT'
            AND EXISTS (SELECT 1 FROM home_service_requests
              WHERE organization_id=? AND id=? AND status='QUALIFYING' AND safety_review_status='CLEARED')`
      ).bind(auth.user.id, transitionToken, tenant.id, quoteId, tenant.id, quote.request_id),
      env.DB.prepare(
        `UPDATE home_service_requests SET status='QUOTED',updated_at=CURRENT_TIMESTAMP,transition_token=?
          WHERE organization_id=? AND id=? AND status='QUALIFYING' AND safety_review_status='CLEARED'
            AND EXISTS (SELECT 1 FROM home_service_quotes
              WHERE organization_id=? AND id=? AND status='ISSUED' AND reviewed_by_user_id=? AND transition_token=?)`
      ).bind(transitionToken, tenant.id, quote.request_id, tenant.id, quoteId, auth.user.id, transitionToken),
      transitionEventStatement(env, {
        organizationId: tenant.id, requestId: quote.request_id, actorUserId: auth.user.id,
        eventType: "QUOTE_ISSUED", transitionToken, metadata: { quote_id: quoteId }
      })
    ], 3);
    if (!committed) return reply({ ok: false, error: "QUOTE_NOT_DRAFT" }, 409);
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
    const transitionToken = crypto.randomUUID();
    const committed = await runGuardedTransitionBatch(env, [
      env.DB.prepare(
        `UPDATE home_service_quotes SET status='ACCEPTED',accepted_by_user_id=?,transition_token=?
          WHERE organization_id=? AND id=? AND status='ISSUED'
            AND EXISTS (SELECT 1 FROM home_service_requests
              WHERE organization_id=? AND id=? AND status='QUOTED' AND safety_review_status='CLEARED' AND client_user_id=?)`
      ).bind(auth.user.id, transitionToken, tenant.id, quoteId, tenant.id, quote.request_id, auth.user.id),
      env.DB.prepare(
        `UPDATE home_service_requests SET status='ACCEPTED',updated_at=CURRENT_TIMESTAMP,transition_token=?
          WHERE organization_id=? AND id=? AND status='QUOTED' AND safety_review_status='CLEARED'
            AND EXISTS (SELECT 1 FROM home_service_quotes
              WHERE organization_id=? AND id=? AND status='ACCEPTED' AND accepted_by_user_id=? AND transition_token=?)`
      ).bind(transitionToken, tenant.id, quote.request_id, tenant.id, quoteId, auth.user.id, transitionToken),
      transitionEventStatement(env, {
        organizationId: tenant.id, requestId: quote.request_id, actorUserId: auth.user.id,
        eventType: "QUOTE_ACCEPTED", transitionToken, metadata: { quote_id: quoteId }
      })
    ], 3);
    if (!committed) return reply({ ok: false, error: "QUOTE_NOT_ACCEPTABLE" }, 409);
    return reply({ ok: true, quote_id: quoteId, status: "ACCEPTED", request_status: "ACCEPTED" });
  } catch {
    return reply({ ok: false, error: "HOME_SERVICE_QUOTE_ACCEPT_FAILED" }, 409);
  }
}

async function createProviderAssignment(request, env, auth, tenant, requestId) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (!hasOnlyKeys(body, new Set(["provider_user_id"]))) return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  const providerUserId = clean(body.provider_user_id, 128);
  if (!providerUserId) return reply({ ok: false, error: "PROVIDER_USER_REQUIRED" }, 400);

  try {
    const target = await env.DB.prepare(
      "SELECT id,service_code,status,safety_review_status FROM home_service_requests WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, requestId).first();
    if (!target) return reply({ ok: false, error: "HOME_SERVICE_REQUEST_NOT_FOUND" }, 404);
    if (target.status !== "ACCEPTED" || target.safety_review_status !== "CLEARED") {
      return reply({ ok: false, error: "REQUEST_NOT_READY_FOR_ASSIGNMENT" }, 409);
    }
    const acceptedQuote = await env.DB.prepare(
      "SELECT id FROM home_service_quotes WHERE organization_id=? AND request_id=? AND status='ACCEPTED' ORDER BY version DESC LIMIT 1"
    ).bind(tenant.id, requestId).first();
    if (!acceptedQuote) return reply({ ok: false, error: "ACCEPTED_QUOTE_REQUIRED" }, 409);

    const candidatesResponse = await listEligibleProviders(env, tenant, requestId);
    if (!candidatesResponse.ok) return candidatesResponse;
    const candidatePayload = await candidatesResponse.json();
    if (!(candidatePayload.candidates || []).some(candidate => candidate.user_id === providerUserId)) {
      return reply({ ok: false, error: "PROVIDER_NOT_ELIGIBLE" }, 409);
    }

    const assignmentId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO home_service_assignments
          (id,organization_id,request_id,quote_id,provider_user_id,status)
         VALUES (?,?,?,?,?,'PROPOSED')`
      ).bind(assignmentId, tenant.id, requestId, acceptedQuote.id, providerUserId),
      eventStatement(env, {
        organizationId: tenant.id, requestId, actorUserId: auth.user.id,
        eventType: "PROVIDER_ASSIGNMENT_PROPOSED",
        metadata: { assignment_id: assignmentId, provider_user_id: providerUserId }
      })
    ]);
    const row = await env.DB.prepare(
      "SELECT id,status,provider_user_id,proposed_at FROM home_service_assignments WHERE organization_id=? AND id=? LIMIT 1"
    ).bind(tenant.id, assignmentId).first();
    if (!row) return reply({ ok: false, error: "ASSIGNMENT_CREATE_UNCONFIRMED" }, 503);
    return reply({ ok: true, assignment: row }, 201);
  } catch {
    return reply({ ok: false, error: "ASSIGNMENT_ALREADY_EXISTS_OR_CREATE_FAILED" }, 409);
  }
}

async function decideProviderAssignment(request, env, auth, tenant, assignmentId, decision) {
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  if (!hasOnlyKeys(parsed.body, new Set())) return reply({ ok: false, error: "UNKNOWN_FIELDS" }, 400);
  try {
    const assignment = await env.DB.prepare(
      "SELECT id,request_id,status FROM home_service_assignments WHERE organization_id=? AND id=? AND provider_user_id=? LIMIT 1"
    ).bind(tenant.id, assignmentId, auth.user.id).first();
    if (!assignment) return reply({ ok: false, error: "ASSIGNMENT_NOT_FOUND" }, 404);
    if (assignment.status !== "PROPOSED") return reply({ ok: false, error: "ASSIGNMENT_NOT_PROPOSED" }, 409);
    const transitionToken = crypto.randomUUID();
    const eventType = decision === "ACCEPTED" ? "PROVIDER_ASSIGNMENT_ACCEPTED" : "PROVIDER_ASSIGNMENT_DECLINED";
    const committed = await runGuardedTransitionBatch(env, [
      env.DB.prepare(
        `UPDATE home_service_assignments
            SET status=?,accepted_at=CASE WHEN ?='ACCEPTED' THEN CURRENT_TIMESTAMP ELSE NULL END,transition_token=?
          WHERE organization_id=? AND id=? AND provider_user_id=? AND status='PROPOSED'`
      ).bind(decision, decision, transitionToken, tenant.id, assignmentId, auth.user.id),
      assignmentTransitionEventStatement(env, {
        organizationId: tenant.id, requestId: assignment.request_id, assignmentId,
        actorUserId: auth.user.id, eventType, transitionToken
      })
    ], 2);
    if (!committed) return reply({ ok: false, error: "ASSIGNMENT_NOT_PROPOSED" }, 409);
    return reply({ ok: true, assignment_id: assignmentId, status: decision });
  } catch (error) {
    const message = String(error?.message || "");
    if (message.includes("HOME_SERVICE_PROVIDER_NOT_ELIGIBLE")) {
      return reply({ ok: false, error: "PROVIDER_ELIGIBILITY_REVOKED" }, 409);
    }
    if (message.includes("UNIQUE constraint failed")) {
      return reply({ ok: false, error: "REQUEST_ALREADY_HAS_ACCEPTED_PROVIDER" }, 409);
    }
    return reply({ ok: false, error: "ASSIGNMENT_DECISION_FAILED" }, 409);
  }
}

export async function handleHomeServicesRoute(request, env, resolveSession, resolveTenant) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/home-services/")) return null;
  if (env.APP_ENV !== "preview" || env.BELYBUZ_HOME_SERVICES_ENABLED !== "true") {
    return reply({ ok: false, error: "HOME_SERVICES_PREVIEW_DISABLED" }, 503);
  }
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method;

  if (path === "/api/home-services/requests" && method === "GET") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set([...CLIENT_ROLES, ...MANAGER_ROLES, "INTERVENANT"]));
    return context.ok ? listRequests(request, env, context.auth, context.tenant) : context.response;
  }
  if (path === "/api/home-services/requests" && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, CLIENT_ROLES);
    return context.ok ? createRequest(request, env, context.auth, context.tenant) : context.response;
  }

  const assignmentCreateMatch = path.match(/^\/api\/home-services\/requests\/([^/]+)\/assignments$/);
  if (assignmentCreateMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, MANAGER_ROLES);
    return context.ok ? createProviderAssignment(request, env, context.auth, context.tenant, decodeURIComponent(assignmentCreateMatch[1])) : context.response;
  }

  const assignmentAcceptMatch = path.match(/^\/api\/home-services\/assignments\/([^/]+)\/accept$/);
  if (assignmentAcceptMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? decideProviderAssignment(request, env, context.auth, context.tenant, decodeURIComponent(assignmentAcceptMatch[1]), "ACCEPTED") : context.response;
  }

  const assignmentDeclineMatch = path.match(/^\/api\/home-services\/assignments\/([^/]+)\/decline$/);
  if (assignmentDeclineMatch && method === "POST") {
    const context = await tenantAuth(request, env, resolveSession, resolveTenant, new Set(["INTERVENANT"]));
    return context.ok ? decideProviderAssignment(request, env, context.auth, context.tenant, decodeURIComponent(assignmentDeclineMatch[1]), "DECLINED") : context.response;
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
