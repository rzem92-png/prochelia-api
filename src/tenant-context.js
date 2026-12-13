const ORG_ROLES = new Set([
  "OWNER", "ADMIN", "MANAGER", "MEMBER", "FINANCE", "READ_ONLY",
  "CLIENT", "INTERVENANT", "ENTREPRISE", "PROVIDER", "SUPPORT"
]);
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

async function organizationSchema(env) {
  if (!env?.DB?.prepare) return null;
  try {
    const tableResult = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('organizations','organization_memberships','organization_creation_requests')"
    ).all();
    const tables = new Set((tableResult?.results || []).map(row => row.name));
    if (!tables.has("organizations") || !tables.has("organization_memberships")) return null;

    const [organizationResult, membershipResult] = await Promise.all([
      env.DB.prepare("PRAGMA table_info(organizations)").all(),
      env.DB.prepare("PRAGMA table_info(organization_memberships)").all()
    ]);
    const organizations = new Set((organizationResult?.results || []).map(row => row.name));
    const memberships = new Set((membershipResult?.results || []).map(row => row.name));
    const hasDisplayName = organizations.has("name") || organizations.has("display_name");
    const requiredOrg = ["id", "country_code", "status", "created_by_user_id"];
    const requiredMembership = ["id", "organization_id", "user_id", "role", "status"];
    if (!hasDisplayName || requiredOrg.some(column => !organizations.has(column)) ||
        requiredMembership.some(column => !memberships.has(column))) return null;

    return { tables, organizations, memberships };
  } catch {
    return null;
  }
}

function organizationProjection(schema, alias = "o") {
  const slug = schema.organizations.has("slug")
    ? `${alias}.slug`
    : `('org-' || lower(replace(${alias}.id, '-', '')))`;
  const nameColumn = schema.organizations.has("name") ? "name" : "display_name";
  const legalName = schema.organizations.has("legal_name") ? `${alias}.legal_name` : "NULL";
  return {
    slug: `${slug} AS slug`,
    name: `${alias}.${nameColumn} AS display_name`,
    legalName: `${legalName} AS legal_name`
  };
}

async function readOrganization(env, schema, organizationId, creatorId) {
  const projection = organizationProjection(schema);
  return env.DB.prepare(
    `SELECT o.id, ${projection.slug}, ${projection.name}, ${projection.legalName},
            o.country_code, o.status
       FROM organizations o
      WHERE o.id = ? AND o.created_by_user_id = ?
      LIMIT 1`
  ).bind(organizationId, creatorId).first();
}

export async function resolveTenantContext(request, env, auth) {
  if (!auth?.user?.id) return { ok: false, response: reply({ ok: false, error: "UNAUTHENTICATED" }, 401) };
  const schema = await organizationSchema(env);
  if (!schema) {
    return { ok: false, response: reply({ ok: false, error: "ORGANIZATION_SCHEMA_UNAVAILABLE", write_enabled: false }, 503) };
  }

  const projection = organizationProjection(schema);
  let rows;
  try {
    const result = await env.DB.prepare(
      `SELECT o.id, ${projection.slug}, ${projection.name.replace("AS display_name", "AS name")},
              o.country_code, o.status AS organization_status,
              m.role, m.status AS membership_status
         FROM organization_memberships m
         JOIN organizations o ON o.id = m.organization_id
        WHERE m.user_id = ? AND UPPER(m.status) = 'ACTIVE' AND UPPER(o.status) = 'ACTIVE'
        ORDER BY name, o.id`
    ).bind(auth.user.id).all();
    rows = result?.results || [];
  } catch {
    return { ok: false, response: reply({ ok: false, error: "TENANT_LOOKUP_FAILED" }, 503) };
  }

  if (!rows.length) return { ok: false, response: reply({ ok: false, error: "TENANT_MEMBERSHIP_REQUIRED" }, 403) };
  const selectedId = clean(request.headers.get("x-belybuz-organization-id"), 128);
  if (!selectedId && rows.length > 1) {
    return {
      ok: false,
      response: reply({
        ok: false,
        error: "TENANT_SELECTION_REQUIRED",
        organizations: rows.map(({ id, slug, name, role }) => ({ id, slug, name, role }))
      }, 409)
    };
  }
  const tenant = selectedId ? rows.find(row => row.id === selectedId) : rows[0];
  if (!tenant) return { ok: false, response: reply({ ok: false, error: "TENANT_ACCESS_DENIED" }, 403) };
  if (!ORG_ROLES.has(String(tenant.role || "").toUpperCase())) {
    return { ok: false, response: reply({ ok: false, error: "TENANT_ROLE_INVALID" }, 403) };
  }
  return {
    ok: true,
    tenant: {
      id: tenant.id, slug: tenant.slug, name: tenant.name,
      country_code: tenant.country_code, role: String(tenant.role).toUpperCase()
    }
  };
}

export async function handleOrganizationRoute(request, env, resolveSession) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/organizations" && url.pathname !== "/api/tenant/context") return null;
  if (!["GET", "POST"].includes(request.method) ||
      (url.pathname === "/api/tenant/context" && request.method !== "GET")) {
    return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, {
      allow: url.pathname === "/api/organizations" ? "GET, POST" : "GET"
    });
  }
  const auth = await resolveSession(request, env);
  if (!auth?.user?.id) return reply({ ok: false, error: "UNAUTHENTICATED" }, 401);
  const schema = await organizationSchema(env);
  if (!schema) return reply({ ok: false, error: "ORGANIZATION_SCHEMA_UNAVAILABLE", write_enabled: false }, 503);

  if (url.pathname === "/api/tenant/context") {
    const result = await resolveTenantContext(request, env, auth);
    return result.ok ? reply({ ok: true, tenant: result.tenant }) : result.response;
  }

  if (request.method === "GET") {
    try {
      const projection = organizationProjection(schema);
      const result = await env.DB.prepare(
        `SELECT o.id, ${projection.slug}, ${projection.name},
                ${projection.legalName}, o.country_code, o.status, m.role,
                m.created_at AS joined_at
           FROM organization_memberships m
           JOIN organizations o ON o.id = m.organization_id
          WHERE m.user_id = ? AND UPPER(m.status) = 'ACTIVE' AND UPPER(o.status) = 'ACTIVE'
          ORDER BY display_name, o.id LIMIT 100`
      ).bind(auth.user.id).all();
      return reply({ ok: true, organizations: result?.results || [], total: result?.results?.length || 0 });
    } catch {
      return reply({ ok: false, error: "ORGANIZATION_DIRECTORY_FAILED" }, 503);
    }
  }

  if (auth.user.role !== "gerante") return reply({ ok: false, error: "FORBIDDEN" }, 403);
  if (!schema.tables.has("organization_creation_requests")) {
    return reply({ ok: false, error: "ORGANIZATION_CREATION_IDEMPOTENCY_SCHEMA_REQUIRED", write_enabled: false }, 503);
  }
  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > 8192) {
    return reply({ ok: false, error: "BODY_TOO_LARGE" }, 413);
  }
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

  const fingerprint = JSON.stringify({ name, legalName, slug, countryCode });
  try {
    const prior = await env.DB.prepare(
      "SELECT request_fingerprint, organization_id FROM organization_creation_requests WHERE created_by_user_id = ? AND idempotency_key = ? LIMIT 1"
    ).bind(auth.user.id, creationKey).first();
    if (prior) {
      if (prior.request_fingerprint !== fingerprint) {
        return reply({ ok: false, error: "IDEMPOTENCY_KEY_REUSED" }, 409);
      }
      const organization = await readOrganization(env, schema, prior.organization_id, auth.user.id);
      if (!organization) return reply({ ok: false, error: "ORGANIZATION_CREATE_UNCONFIRMED" }, 503);
      return reply({ ok: true, organization, idempotent_replay: true });
    }

    const id = crypto.randomUUID();
    const membershipId = crypto.randomUUID();
    const requestId = crypto.randomUUID();
    const organizationColumns = ["id"];
    const organizationValues = [id];
    if (schema.organizations.has("slug")) {
      organizationColumns.push("slug");
      organizationValues.push(slug);
    }
    const displayColumn = schema.organizations.has("name") ? "name" : "display_name";
    organizationColumns.push(displayColumn);
    organizationValues.push(name);
    if (schema.organizations.has("legal_name")) {
      organizationColumns.push("legal_name");
      organizationValues.push(legalName);
    }
    organizationColumns.push("country_code", "created_by_user_id");
    organizationValues.push(countryCode, auth.user.id);
    if (schema.organizations.has("creation_key")) {
      organizationColumns.push("creation_key");
      organizationValues.push(creationKey);
    }
    const organizationSql =
      `INSERT INTO organizations(${organizationColumns.join(",")}) VALUES(${organizationColumns.map(() => "?").join(",")})`;

    await env.DB.batch([
      env.DB.prepare(organizationSql).bind(...organizationValues),
      env.DB.prepare(
        "INSERT INTO organization_memberships(id,organization_id,user_id,role) VALUES(?,?,?,'OWNER')"
      ).bind(membershipId, id, auth.user.id),
      env.DB.prepare(
        "INSERT INTO organization_creation_requests(id,created_by_user_id,idempotency_key,request_fingerprint,organization_id) VALUES(?,?,?,?,?)"
      ).bind(requestId, auth.user.id, creationKey, fingerprint, id)
    ]);

    const organization = await readOrganization(env, schema, id, auth.user.id);
    if (!organization) return reply({ ok: false, error: "ORGANIZATION_CREATE_UNCONFIRMED" }, 503);
    return reply({
      ok: true, organization,
      membership: { user_id: auth.user.id, role: "OWNER" },
      idempotent_replay: false
    }, 201);
  } catch {
    return reply({ ok: false, error: "ORGANIZATION_CREATE_CONFLICT" }, 409);
  }
}
