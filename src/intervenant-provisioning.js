import { resolveTenantContext } from "./tenant-context.js";

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function clean(value, max = 240) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.endsWith(".invalid");
}

async function requestFingerprint(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Preview-only fixture provisioning. It deliberately accepts only .invalid
 * addresses and is disabled unless the Preview Worker explicitly opts in.
 * Production account invitations must use a verified email-delivery flow.
 */
export async function handleDemoIntervenantCreate(request, env, resolveSession, hashPassword) {
  if (env?.BELYBUZ_DEMO_PROVISIONING !== "true") {
    return reply({ ok: false, error: "NOT_FOUND" }, 404);
  }
  if (request.method !== "POST") {
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const auth = await resolveSession(request, env);
  if (!auth?.user?.id) return reply({ ok: false, error: "UNAUTHENTICATED" }, 401);
  if (auth.user.role !== "gerante") return reply({ ok: false, error: "FORBIDDEN" }, 403);

  const tenantResult = await resolveTenantContext(request, env, auth);
  if (!tenantResult.ok) return tenantResult.response;
  if (!["OWNER", "MANAGER", "ADMIN"].includes(tenantResult.tenant.role)) {
    return reply({ ok: false, error: "TENANT_ROLE_FORBIDDEN" }, 403);
  }

  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > 8192) {
    return reply({ ok: false, error: "BODY_TOO_LARGE" }, 413);
  }

  let body;
  try { body = await request.json(); }
  catch { return reply({ ok: false, error: "INVALID_JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return reply({ ok: false, error: "INVALID_BODY" }, 400);
  }

  const email = clean(body.email, 254).toLowerCase();
  const firstName = clean(body.first_name, 100);
  const lastName = clean(body.last_name, 100);
  const phone = clean(body.phone, 40) || null;
  const password = body.password;
  const professionalStatus = clean(body.professional_status, 120) || null;
  const description = clean(body.description, 1000) || null;
  const serviceArea = clean(body.service_area, 240) || null;
  const hourlyRate = body.hourly_rate == null || body.hourly_rate === ""
    ? null
    : Number(body.hourly_rate);
  const idempotencyKey = clean(request.headers.get("idempotency-key") || body.idempotency_key, 200);

  if (!validEmail(email)) return reply({ ok: false, error: "DEMO_EMAIL_MUST_USE_INVALID_DOMAIN" }, 400);
  if (!firstName || !lastName) return reply({ ok: false, error: "NAME_REQUIRED" }, 400);
  if (typeof password !== "string" || password.length < 12 || password.length > 200) {
    return reply({ ok: false, error: "PASSWORD_INVALID", password_min_length: 12 }, 400);
  }
  if (hourlyRate !== null && (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 10000)) {
    return reply({ ok: false, error: "HOURLY_RATE_INVALID" }, 400);
  }
  if (!idempotencyKey) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);

  const tenantId = tenantResult.tenant.id;
  const scope = "demo-intervenant:" + tenantId + ":" + auth.user.id;
  const fingerprint = await requestFingerprint({
    email, firstName, lastName, phone, professionalStatus, description, serviceArea, hourlyRate
  });

  try {
    const prior = await env.DB.prepare(
      "SELECT request_hash,response_json,status_code FROM idempotency_records WHERE scope=? AND idem_key=? LIMIT 1"
    ).bind(scope, idempotencyKey).first();

    if (prior) {
      if (prior.request_hash !== fingerprint || !prior.response_json) {
        return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
      }
      const replay = JSON.parse(prior.response_json);
      return reply({ ...replay, idempotent_replay: true }, 200);
    }

    const userId = crypto.randomUUID();
    const profileId = crypto.randomUUID();
    const membershipId = crypto.randomUUID();
    const resourceLinkId = crypto.randomUUID();
    const idempotencyId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const responseBody = {
      ok: true,
      user: {
        id: userId, role: "intervenant", email,
        first_name: firstName, last_name: lastName, phone
      },
      intervenant: {
        id: profileId, tenant_id: tenantId,
        professional_status: professionalStatus,
        service_area: serviceArea,
        validation_status: "pending"
      },
      membership: { organization_id: tenantId, role: "PROVIDER", status: "active" },
      idempotent_replay: false
    };

    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO idempotency_records(id,scope,idem_key,request_hash,response_json,status_code) VALUES(?,?,?,?,?,201)"
      ).bind(idempotencyId, scope, idempotencyKey, fingerprint, JSON.stringify(responseBody)),
      env.DB.prepare(
        "INSERT INTO users(id,role,email,first_name,last_name,phone,password_hash,status) VALUES(?,'intervenant',?,?,?,?,?,'active')"
      ).bind(userId, email, firstName, lastName, phone, passwordHash),
      env.DB.prepare(
        "INSERT INTO intervenants(id,user_id,professional_status,description,service_area,hourly_rate,validation_status,tenant_id) VALUES(?,?,?,?,?,?,'pending',?)"
      ).bind(profileId, userId, professionalStatus, description, serviceArea, hourlyRate, tenantId),
      env.DB.prepare(
        "INSERT INTO organization_memberships(id,organization_id,user_id,role,status,invited_by_user_id,activated_at) VALUES(?,?,?,'PROVIDER','active',?,CURRENT_TIMESTAMP)"
      ).bind(membershipId, tenantId, userId, auth.user.id),
      env.DB.prepare(
        "INSERT INTO organization_resource_links(id,organization_id,resource_type,resource_id,status,linked_by_user_id) VALUES(?,?,'intervenant',?,'active',?)"
      ).bind(resourceLinkId, tenantId, profileId, auth.user.id)
    ]);

    return reply(responseBody, 201);
  } catch (error) {
    // Keep the response fail-closed while logging a classified D1 diagnostic.
    // Constraint/uniqueness failures are conflicts; schema/binding faults are
    // service-unavailable and must not be misreported as a duplicate account.
    const message = String(error?.message || "");
    const name = String(error?.name || "D1_ERROR");
    const constraint = /constraint|unique|foreign key/i.test(message);
    const schema = /no such (table|column)|has no column|no column named|SQLITE_ERROR/i.test(message);
    console.error("DEMO_INTERVENANT_PROVISION_FAILED", JSON.stringify({
      name,
      category: constraint ? "CONSTRAINT" : schema ? "SCHEMA" : "DATABASE",
      code: typeof error?.code === "string" ? error.code.slice(0, 40) : null
    }));
    return constraint
      ? reply({ ok: false, error: "DEMO_INTERVENANT_PROVISION_CONFLICT" }, 409)
      : reply({ ok: false, error: schema ? "DEMO_INTERVENANT_SCHEMA_UNAVAILABLE" : "DEMO_INTERVENANT_DATABASE_UNAVAILABLE" }, 503);
  }
}
