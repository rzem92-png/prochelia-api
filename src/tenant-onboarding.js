const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const INVITABLE_ROLES = new Set(["CLIENT", "PROVIDER"]);
const MANAGER_ROLES = new Set(["OWNER", "MANAGER"]);

function tokenValue() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function boundedText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function changes(result) {
  return Number(result?.meta?.changes || 0);
}

function previewOnboardingEnabled(env) {
  return String(env?.APP_ENV || "").toLowerCase() === "preview" &&
    env?.BELYBUZ_CLIENT_ONBOARDING_ENABLED === "true";
}

async function managerContext(request, env, deps) {
  const auth = await deps.getSessionUser(request, env);
  if (!auth?.user?.id) return { response: deps.json({ ok:false, error:"UNAUTHENTICATED" }, 401) };
  const tenant = await deps.resolveFinanceTenantContext(request, env, auth.user);
  if (tenant.response) return { response: tenant.response };
  if (!tenant.tenantContext || !MANAGER_ROLES.has(String(tenant.tenantContext.membership_role || "").toUpperCase())) {
    return { response: deps.json({ ok:false, error:"ORGANIZATION_MANAGER_REQUIRED" }, 403) };
  }
  return { auth, tenantId: tenant.tenantContext.organization_id };
}

async function createOrganization(request, env, deps) {
  if (!previewOnboardingEnabled(env)) {
    return deps.json({ ok:false, error:"CLIENT_ONBOARDING_PREVIEW_ONLY", write_enabled:false }, 503);
  }
  const auth = await deps.getSessionUser(request, env);
  if (!auth?.user?.id) return deps.json({ ok:false, error:"UNAUTHENTICATED" }, 401);
  if (String(auth.user.role || "").toLowerCase() !== "gerante") {
    return deps.json({ ok:false, error:"GERANTE_ROLE_REQUIRED" }, 403);
  }
  if (!env.DB) return deps.json({ ok:false, error:"DATABASE_UNAVAILABLE" }, 503);
  const body = await deps.readJson(request) || {};
  const rawDisplayName = String(body.display_name || "").trim();
  const rawLegalName = String(body.legal_name || "").trim();
  const displayName = boundedText(rawDisplayName, 120);
  const legalName = boundedText(rawLegalName, 160) || null;
  const countryCode = String(body.country_code || "FR").trim().toUpperCase();
  if (rawDisplayName.length < 2 || rawDisplayName.length > 120 || rawLegalName.length > 160 || !/^[A-Z]{2}$/.test(countryCode)) {
    return deps.json({ ok:false, error:"INVALID_ORGANIZATION_DATA" }, 400);
  }
  const organizationId = crypto.randomUUID();
  const membershipId = crypto.randomUUID();
  try {
    const results = await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO organizations (id,legal_name,display_name,country_code,status,created_by_user_id) VALUES (?,?,?,?,'active',?)"
      ).bind(organizationId, legalName, displayName, countryCode, auth.user.id),
      env.DB.prepare(
        "INSERT INTO organization_memberships (id,organization_id,user_id,role,status,invited_by_user_id,activated_at) VALUES (?,?,?,'OWNER','active',?,CURRENT_TIMESTAMP)"
      ).bind(membershipId, organizationId, auth.user.id, auth.user.id)
    ]);
    if (changes(results?.[0]) !== 1 || changes(results?.[1]) !== 1) {
      return deps.json({ ok:false, error:"ORGANIZATION_CREATE_CONFLICT" }, 409);
    }
    return deps.json({
      ok:true,
      organization:{ id:organizationId, display_name:displayName, legal_name:legalName, country_code:countryCode, role:"OWNER" }
    }, 201);
  } catch {
    return deps.json({ ok:false, error:"ORGANIZATION_CREATE_FAILED" }, 503);
  }
}

async function createInvitation(request, env, deps) {
  if (!previewOnboardingEnabled(env)) {
    return deps.json({ ok:false, error:"CLIENT_ONBOARDING_PREVIEW_ONLY", write_enabled:false }, 503);
  }
  if (!env.DB) return deps.json({ ok:false, error:"DATABASE_UNAVAILABLE" }, 503);
  const context = await managerContext(request, env, deps);
  if (context.response) return context.response;
  const body = await deps.readJson(request) || {};
  const email = deps.normalizeEmail(body.email);
  const role = String(body.role || "").trim().toUpperCase();
  if (!deps.validEmail(email) || !INVITABLE_ROLES.has(role)) {
    return deps.json({ ok:false, error:"INVALID_INVITATION_DATA" }, 400);
  }
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM organization_invitations WHERE organization_id=? AND invited_by_user_id=? AND created_at >= datetime('now','-1 hour')"
  ).bind(context.tenantId, context.auth.user.id).first();
  if (Number(recent?.total || 0) >= 20) {
    return deps.json({ ok:false, error:"INVITATION_RATE_LIMITED" }, 429);
  }
  const token = tokenValue();
  const tokenHash = await deps.sha256Base64url(token);
  const invitationId = crypto.randomUUID();
  try {
    const result = await env.DB.prepare(
      `INSERT INTO organization_invitations
        (id,organization_id,email,role,token_hash,status,invited_by_user_id,expires_at)
       SELECT ?,?,?,?,?,'PENDING',?,datetime('now','+72 hours')
        WHERE EXISTS (
          SELECT 1 FROM organization_memberships m
          JOIN organizations o ON o.id=m.organization_id
          WHERE m.organization_id=? AND m.user_id=? AND m.status='active'
            AND m.role IN ('OWNER','MANAGER') AND o.status='active'
        )
        AND NOT EXISTS (
          SELECT 1 FROM organization_invitations i
          WHERE i.organization_id=? AND i.email=? AND i.status='PENDING'
            AND julianday(i.expires_at)>julianday('now')
        )
        AND (SELECT COUNT(*) FROM organization_invitations
          WHERE organization_id=? AND invited_by_user_id=?
            AND created_at>=datetime('now','-1 hour')) < 20`
    ).bind(invitationId, context.tenantId, email, role, tokenHash, context.auth.user.id,
      context.tenantId, context.auth.user.id, context.tenantId, email,
      context.tenantId, context.auth.user.id).run();
    if (changes(result) !== 1) return deps.json({ ok:false, error:"INVITATION_ALREADY_PENDING_OR_ACCESS_REVOKED" }, 409);
    return deps.json({
      ok:true,
      invitation:{ id:invitationId, email, role, expires_in_hours:72 },
      invite_token:token,
      delivery:"MANUAL_LINK",
      note:"Le jeton brut n'est affiché qu'une fois. Transmettez le lien par un canal privé."
    }, 201);
  } catch {
    return deps.json({ ok:false, error:"INVITATION_CREATE_FAILED" }, 503);
  }
}

async function listInvitations(request, env, deps) {
  if (!previewOnboardingEnabled(env)) {
    return deps.json({ ok:false, error:"CLIENT_ONBOARDING_PREVIEW_ONLY", read_enabled:false }, 503);
  }
  const context = await managerContext(request, env, deps);
  if (context.response) return context.response;
  try {
    const result = await env.DB.prepare(
      `SELECT id,email,role,status,expires_at,created_at,accepted_at,revoked_at,
              CASE WHEN julianday(expires_at)<=julianday('now') AND status='PENDING' THEN 1 ELSE 0 END AS expired
         FROM organization_invitations WHERE organization_id=?
        ORDER BY created_at DESC LIMIT 100`
    ).bind(context.tenantId).all();
    return deps.json({ ok:true, invitations:result.results || [] });
  } catch {
    return deps.json({ ok:false, error:"INVITATION_LIST_UNAVAILABLE" }, 503);
  }
}

async function revokeInvitation(request, env, deps, invitationId) {
  if (!previewOnboardingEnabled(env)) {
    return deps.json({ ok:false, error:"CLIENT_ONBOARDING_PREVIEW_ONLY", write_enabled:false }, 503);
  }
  const context = await managerContext(request, env, deps);
  if (context.response) return context.response;
  try {
    const result = await env.DB.prepare(
      "UPDATE organization_invitations SET status='REVOKED',revoked_at=CURRENT_TIMESTAMP WHERE id=? AND organization_id=? AND status='PENDING'"
    ).bind(invitationId, context.tenantId).run();
    if (changes(result) !== 1) return deps.json({ ok:false, error:"INVITATION_NOT_PENDING" }, 409);
    return deps.json({ ok:true, revoked:true });
  } catch {
    return deps.json({ ok:false, error:"INVITATION_REVOKE_FAILED" }, 503);
  }
}

async function acceptInvitation(request, env, deps) {
  if (!previewOnboardingEnabled(env)) {
    return deps.json({ ok:false, error:"CLIENT_ONBOARDING_PREVIEW_ONLY", write_enabled:false }, 503);
  }
  if (!env.DB) return deps.json({ ok:false, error:"DATABASE_UNAVAILABLE" }, 503);
  const body = await deps.readJson(request) || {};
  const token = String(body.invite_token || body.token || "").trim();
  if (!TOKEN_PATTERN.test(token) || body.adult_confirmed !== true) {
    return deps.json({ ok:false, error:"INVITATION_TOKEN_AND_ADULT_CONFIRMATION_REQUIRED" }, 400);
  }
  const tokenHash = await deps.sha256Base64url(token);
  let invitation;
  try {
    invitation = await env.DB.prepare(
      `SELECT i.id,i.organization_id,i.email,i.role,i.invited_by_user_id,o.display_name
         FROM organization_invitations i JOIN organizations o ON o.id=i.organization_id
        WHERE i.token_hash=? AND i.status='PENDING' AND julianday(i.expires_at)>julianday('now')
          AND o.status='active'
          AND EXISTS (SELECT 1 FROM organization_memberships m
            WHERE m.organization_id=i.organization_id AND m.user_id=i.invited_by_user_id
              AND m.status='active' AND m.role IN ('OWNER','MANAGER'))
        LIMIT 1`
    ).bind(tokenHash).first();
  } catch {
    return deps.json({ ok:false, error:"INVITATION_LOOKUP_UNAVAILABLE" }, 503);
  }
  if (!invitation) return deps.json({ ok:false, error:"INVITATION_INVALID_OR_EXPIRED" }, 410);

  const auth = await deps.getSessionUser(request, env);
  const existingUser = auth?.user || null;
  const expectedUserRole = invitation.role === "CLIENT" ? "client" : "intervenant";
  let userId, firstName, lastName, phone = null, passwordHash = null, newAccount = false;
  if (existingUser) {
    if (deps.normalizeEmail(existingUser.email) !== invitation.email ||
        String(existingUser.role || "").toLowerCase() !== expectedUserRole) {
      return deps.json({ ok:false, error:"INVITATION_ACCOUNT_MISMATCH" }, 403);
    }
    userId = existingUser.id;
    firstName = existingUser.first_name;
    lastName = existingUser.last_name;
    phone = existingUser.phone || null;
  } else {
    firstName = boundedText(body.first_name, 80);
    lastName = boundedText(body.last_name, 80);
    phone = boundedText(body.phone, 40) || null;
    if (firstName.length < 1 || lastName.length < 1 || !deps.validPassword(body.password)) {
      return deps.json({ ok:false, error:"INVALID_INVITATION_ACCOUNT_DATA" }, 400);
    }
    const duplicate = await env.DB.prepare("SELECT id FROM users WHERE email=? LIMIT 1").bind(invitation.email).first();
    if (duplicate) return deps.json({ ok:false, error:"INVITATION_REQUIRES_EXISTING_ACCOUNT_LOGIN" }, 409);
    userId = crypto.randomUUID();
    passwordHash = await deps.hashPassword(body.password);
    newAccount = true;
  }

  const membershipId = crypto.randomUUID();
  const profileId = crypto.randomUUID();
  const resourceLinkId = crypto.randomUUID();
  const sessionId = newAccount ? crypto.randomUUID() : null;
  const sessionToken = newAccount ? tokenValue() : null;
  const sessionHash = newAccount ? await deps.sha256Base64url(sessionToken) : null;
  const sessionExpiry = newAccount
    ? new Date(Date.now() + deps.SESSION_TTL_SECONDS * 1000).toISOString()
    : null;

  const statements = [
    env.DB.prepare(
      `UPDATE organization_invitations SET status='ACCEPTED',accepted_user_id=?,accepted_at=CURRENT_TIMESTAMP
        WHERE id=? AND token_hash=? AND status='PENDING' AND julianday(expires_at)>julianday('now')
          AND EXISTS (SELECT 1 FROM organizations o WHERE o.id=organization_invitations.organization_id AND o.status='active')
          AND EXISTS (SELECT 1 FROM organization_memberships m
            WHERE m.organization_id=organization_invitations.organization_id
              AND m.user_id=organization_invitations.invited_by_user_id
              AND m.status='active' AND m.role IN ('OWNER','MANAGER'))`
    ).bind(userId, invitation.id, tokenHash)
  ];

  if (newAccount) {
    statements.push(env.DB.prepare(
      `INSERT INTO users (id,role,email,first_name,last_name,phone,password_hash,status,adult_confirmed_at)
       SELECT ?,?,?, ?,?,?,?,'active',CURRENT_TIMESTAMP
         FROM organization_invitations WHERE id=? AND status='ACCEPTED' AND accepted_user_id=?`
    ).bind(userId, expectedUserRole, invitation.email, firstName, lastName, phone, passwordHash, invitation.id, userId));
  } else {
    statements.push(env.DB.prepare(
      "UPDATE users SET adult_confirmed_at=COALESCE(adult_confirmed_at,CURRENT_TIMESTAMP) WHERE id=? AND email=? AND role=? AND status='active'"
    ).bind(userId, invitation.email, expectedUserRole));
  }

  statements.push(env.DB.prepare(
    `INSERT INTO organization_memberships
      (id,organization_id,user_id,role,status,invited_by_user_id,activated_at)
     SELECT ?,organization_id,?,role,'active',invited_by_user_id,CURRENT_TIMESTAMP
       FROM organization_invitations WHERE id=? AND status='ACCEPTED' AND accepted_user_id=?
     ON CONFLICT(organization_id,user_id) DO UPDATE SET
       role=excluded.role,status='active',invited_by_user_id=excluded.invited_by_user_id,
       activated_at=CURRENT_TIMESTAMP,revoked_at=NULL`
  ).bind(membershipId, userId, invitation.id, userId));

  if (invitation.role === "CLIENT") {
    statements.push(env.DB.prepare(
      "INSERT INTO clients (id,user_id,tenant_id) SELECT ?,?,NULL WHERE NOT EXISTS (SELECT 1 FROM clients WHERE user_id=?)"
    ).bind(profileId, userId, userId));
    statements.push(env.DB.prepare(
      `INSERT INTO organization_resource_links
        (id,organization_id,resource_type,resource_id,status,linked_by_user_id)
       SELECT ?,i.organization_id,'client',c.id,'active',i.invited_by_user_id
         FROM organization_invitations i JOIN clients c ON c.user_id=?
        WHERE i.id=? AND i.status='ACCEPTED' AND i.accepted_user_id=?
       ON CONFLICT(organization_id,resource_type,resource_id) DO UPDATE SET status='active',revoked_at=NULL`
    ).bind(resourceLinkId, userId, invitation.id, userId));
  } else {
    statements.push(env.DB.prepare(
      "INSERT INTO intervenants (id,user_id,professional_status,validation_status,tenant_id) SELECT ?,?,'independent','pending',NULL WHERE NOT EXISTS (SELECT 1 FROM intervenants WHERE user_id=?)"
    ).bind(profileId, userId, userId));
    statements.push(env.DB.prepare(
      `INSERT INTO organization_resource_links
        (id,organization_id,resource_type,resource_id,status,linked_by_user_id)
       SELECT ?,i.organization_id,'intervenant',p.id,'active',i.invited_by_user_id
         FROM organization_invitations i JOIN intervenants p ON p.user_id=?
        WHERE i.id=? AND i.status='ACCEPTED' AND i.accepted_user_id=?
       ON CONFLICT(organization_id,resource_type,resource_id) DO UPDATE SET status='active',revoked_at=NULL`
    ).bind(resourceLinkId, userId, invitation.id, userId));
  }

  if (newAccount) {
    statements.push(env.DB.prepare(
      `INSERT INTO sessions (id,user_id,token_hash,expires_at)
       SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM organization_invitations WHERE id=? AND status='ACCEPTED' AND accepted_user_id=?)`
    ).bind(sessionId, userId, sessionHash, sessionExpiry, invitation.id, userId));
  }

  try {
    const results = await env.DB.batch(statements);
    if (changes(results?.[0]) !== 1 || changes(results?.[1]) !== 1 || changes(results?.[2]) !== 1) {
      return deps.json({ ok:false, error:"INVITATION_ACCEPTANCE_CONFLICT" }, 409);
    }
    const headers = newAccount ? { "set-cookie": deps.sessionCookie(sessionToken) } : {};
    return deps.json({
      ok:true,
      user:{ id:userId, role:expectedUserRole, email:invitation.email, first_name:firstName, last_name:lastName, phone, status:"active", preferred_language:"fr" },
      organization:{ id:invitation.organization_id, display_name:invitation.display_name, role:invitation.role },
      new_account:newAccount
    }, 200, headers);
  } catch {
    return deps.json({ ok:false, error:"INVITATION_ACCEPTANCE_FAILED" }, 409);
  }
}

export async function handleTenantOnboardingRoute(request, env, deps) {
  const url = new URL(request.url);
  if (url.pathname === "/api/organizations" && request.method === "POST") {
    return createOrganization(request, env, deps);
  }
  if (url.pathname === "/api/organizations/invitations" && request.method === "POST") {
    return createInvitation(request, env, deps);
  }
  if (url.pathname === "/api/organizations/invitations" && request.method === "GET") {
    return listInvitations(request, env, deps);
  }
  const revoke = url.pathname.match(/^\/api\/organizations\/invitations\/([A-Za-z0-9_-]{1,128})\/revoke$/);
  if (revoke && request.method === "POST") {
    return revokeInvitation(request, env, deps, revoke[1]);
  }
  if (url.pathname === "/api/auth/invitations/accept" && request.method === "POST") {
    return acceptInvitation(request, env, deps);
  }
  return null;
}
