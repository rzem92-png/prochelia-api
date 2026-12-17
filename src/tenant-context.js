const ORG_ROLES = new Set(["OWNER","ADMIN","MANAGER","MEMBER","FINANCE","READ_ONLY","CLIENT","INTERVENANT","ENTREPRISE"]);
const ORG_SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;

function reply(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function clean(value, max = 160) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function slugify(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
}

async function schemaReady(env) {
  if (!env?.DB?.prepare) return false;
  try {
    const result = await env.DB.prepare(
      "SELECT name, sql FROM sqlite_master WHERE type='table' AND name IN ('organizations','organization_memberships')"
    ).all();
    const definitions = new Map((result?.results || []).map(row => [row.name, String(row.sql || "")]));
    const organizations = definitions.get("organizations") || "";
    const memberships = definitions.get("organization_memberships") || "";
    // Table names alone are not a schema contract. Preview currently has legacy
    // tables with the same names but different columns, status literals and roles.
    const organizationContract = [
      "slug TEXT NOT NULL", "name TEXT NOT NULL", "creation_key TEXT NOT NULL",
      "'ACTIVE'", "'SUSPENDED'", "'ARCHIVED'"
    ];
    const membershipContract = [
      "'OWNER'", "'ADMIN'", "'MANAGER'", "'MEMBER'", "'FINANCE'",
      "'READ_ONLY'", "'CLIENT'", "'INTERVENANT'", "'ENTREPRISE'",
      "'ACTIVE'", "'SUSPENDED'", "'REVOKED'"
    ];
    if (!organizationContract.every(token => organizations.includes(token)) ||
        !membershipContract.every(token => memberships.includes(token))) return false;

    // sqlite_master checks declared constraints; table_info independently proves
    // every column consumed by tenant resolution and organization routes exists.
    const [organizationInfo, membershipInfo] = await Promise.all([
      env.DB.prepare("PRAGMA table_info(organizations)").all(),
      env.DB.prepare("PRAGMA table_info(organization_memberships)").all()
    ]);
    const organizationColumns = new Set((organizationInfo?.results || []).map(row => row.name));
    const membershipColumns = new Set((membershipInfo?.results || []).map(row => row.name));
    const requiredOrganizationColumns = [
      "id", "slug", "name", "legal_name", "country_code", "status",
      "created_by_user_id", "creation_key", "created_at", "updated_at"
    ];
    const requiredMembershipColumns = [
      "id", "organization_id", "user_id", "role", "status", "created_at", "updated_at"
    ];
    const normalizedOrganizations = organizations.replace(/\\s+/g, " ").toLowerCase();
    const normalizedMemberships = memberships.replace(/\\s+/g, " ").toLowerCase();
    return requiredOrganizationColumns.every(column => organizationColumns.has(column)) &&
      requiredMembershipColumns.every(column => membershipColumns.has(column)) &&
      normalizedOrganizations.includes("unique (created_by_user_id, creation_key)") &&
      normalizedMemberships.includes("unique (organization_id, user_id)");
  } catch {
    return false;
  }
}

export async function resolveTenantContext(request, env, auth) {
  if (!auth?.user?.id) return { ok: false, response: reply({ ok: false, error: "UNAUTHENTICATED" }, 401) };
  if (!(await schemaReady(env))) {
    return { ok: false, response: reply({ ok: false, error: "ORGANIZATION_SCHEMA_UNAVAILABLE", write_enabled: false }, 503) };
  }

  let rows;
  try {
    const result = await env.DB.prepare(
      `SELECT o.id, o.slug, o.name, o.country_code, o.status AS organization_status,
              m.role, m.status AS membership_status
         FROM organization_memberships m
         JOIN organizations o ON o.id = m.organization_id
        WHERE m.user_id = ? AND m.status = 'ACTIVE' AND o.status = 'ACTIVE'
        ORDER BY o.name, o.id`
    ).bind(auth.user.id).all();
    rows = result?.results || [];
  } catch {
    return { ok: false, response: reply({ ok: false, error: "TENANT_LOOKUP_FAILED" }, 503) };
  }

  if (!rows.length) return { ok: false, response: reply({ ok: false, error: "TENANT_MEMBERSHIP_REQUIRED" }, 403) };
  const selectedId = clean(request.headers.get("x-belybuz-organization-id"), 128);
  if (!selectedId && rows.length > 1) {
    return { ok: false, response: reply({ ok: false, error: "TENANT_SELECTION_REQUIRED", organizations: rows.map(({id,slug,name,role}) => ({id,slug,name,role})) }, 409) };
  }
  const tenant = selectedId ? rows.find(row => row.id === selectedId) : rows[0];
  if (!tenant) return { ok: false, response: reply({ ok: false, error: "TENANT_ACCESS_DENIED" }, 403) };
  if (!ORG_ROLES.has(tenant.role)) return { ok: false, response: reply({ ok: false, error: "TENANT_ROLE_INVALID" }, 403) };
  return { ok: true, tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name, country_code: tenant.country_code, role: tenant.role } };
}

export async function handleOrganizationRoute(request, env, resolveSession) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/organizations" && url.pathname !== "/api/tenant/context") return null;
  if (!["GET","POST"].includes(request.method) || (url.pathname === "/api/tenant/context" && request.method !== "GET")) {
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, { allow: url.pathname === "/api/organizations" ? "GET, POST" : "GET" });
  }
  const auth = await resolveSession(request, env);
  if (!auth?.user?.id) return reply({ ok: false, error: "UNAUTHENTICATED" }, 401);
  if (!(await schemaReady(env))) return reply({ ok: false, error: "ORGANIZATION_SCHEMA_UNAVAILABLE", write_enabled: false }, 503);

  if (url.pathname === "/api/tenant/context") {
    const result = await resolveTenantContext(request, env, auth);
    return result.ok ? reply({ ok: true, tenant: result.tenant }) : result.response;
  }

  if (request.method === "GET") {
    try {
      const result = await env.DB.prepare(
        `SELECT o.id, o.slug, o.name AS display_name, o.legal_name, o.country_code, o.status, m.role, m.created_at AS joined_at
           FROM organization_memberships m
           JOIN organizations o ON o.id = m.organization_id
          WHERE m.user_id = ? AND m.status = 'ACTIVE' AND o.status = 'ACTIVE'
          ORDER BY o.name, o.id LIMIT 100`
      ).bind(auth.user.id).all();
      return reply({ ok: true, organizations: result?.results || [], total: result?.results?.length || 0 });
    } catch {
      return reply({ ok: false, error: "ORGANIZATION_DIRECTORY_FAILED" }, 503);
    }
  }

  if (auth.user.role !== "gerante") return reply({ ok: false, error: "FORBIDDEN" }, 403);
  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > 8192) return reply({ ok: false, error: "BODY_TOO_LARGE" }, 413);
  let body;
  try { body = await request.json(); } catch { return reply({ ok: false, error: "INVALID_JSON" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ ok: false, error: "INVALID_BODY" }, 400);
  const name = clean(body.display_name ?? body.name);
  const legalName = clean(body.legal_name, 200) || null;
  const slug = clean(body.slug, 48).toLowerCase() || slugify(name);
  const countryCode = clean(body.country_code, 2).toUpperCase() || "FR";
  const creationKey = clean(body.idempotency_key, 200);
  if (name.length < 2) return reply({ ok: false, error: "ORGANIZATION_NAME_REQUIRED" }, 400);
  if (!ORG_SLUG.test(slug)) return reply({ ok: false, error: "ORGANIZATION_SLUG_INVALID" }, 400);
  if (!/^[A-Z]{2}$/.test(countryCode)) return reply({ ok: false, error: "COUNTRY_CODE_INVALID" }, 400);
  if (!creationKey) return reply({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, 400);

  try {
    const prior = await env.DB.prepare(
      "SELECT id,slug,name,legal_name,country_code,status FROM organizations WHERE created_by_user_id=? AND creation_key=? LIMIT 1"
    ).bind(auth.user.id, creationKey).first();
    if (prior) {
      const same = prior.slug === slug && prior.name === name && prior.legal_name === legalName && prior.country_code === countryCode;
      return same ? reply({ ok: true, organization: prior, idempotent_replay: true }) :
        reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
    }
    const id = crypto.randomUUID();
    const membershipId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO organizations(id,slug,name,legal_name,country_code,status,created_by_user_id,creation_key) VALUES(?,?,?,?,?, 'ACTIVE', ?, ?)"
      ).bind(id, slug, name, legalName, countryCode, auth.user.id, creationKey),
      env.DB.prepare(
        "INSERT INTO organization_memberships(id,organization_id,user_id,role,status) VALUES(?,?,?,'OWNER','ACTIVE')"
      ).bind(membershipId, id, auth.user.id)
    ]);
    const organization = await env.DB.prepare(
      "SELECT id,slug,name AS display_name,legal_name,country_code,status FROM organizations WHERE id=? AND created_by_user_id=? LIMIT 1"
    ).bind(id, auth.user.id).first();
    if (!organization) return reply({ ok: false, error: "ORGANIZATION_CREATE_UNCONFIRMED" }, 503);
    return reply({ ok: true, organization, membership: { user_id: auth.user.id, role: "OWNER" }, idempotent_replay: false }, 201);
  } catch {
    return reply({ ok: false, error: "ORGANIZATION_CREATE_CONFLICT" }, 409);
  }
}
