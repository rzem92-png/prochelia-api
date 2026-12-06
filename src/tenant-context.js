const ORGANIZATION_HEADER = "x-belybuz-organization-id";

const ROLE_PERMISSIONS = Object.freeze({
  OWNER: Object.freeze([
    "directory:read", "directory:write", "missions:read", "missions:write",
    "finance:read", "finance:export", "finance:manage", "support:read",
    "support:manage", "members:manage", "settings:manage", "nexus:execute"
  ]),
  MANAGER: Object.freeze([
    "directory:read", "directory:write", "missions:read", "missions:write",
    "finance:read", "finance:export", "support:read", "support:manage"
  ]),
  FINANCE: Object.freeze(["finance:read", "finance:export"]),
  SUPPORT: Object.freeze(["support:read", "support:manage", "missions:read"]),
  CLIENT: Object.freeze(["missions:read"]),
  PROVIDER: Object.freeze(["missions:read"])
});

function failure(status, error) {
  return { ok: false, status, error };
}

function validOrganizationId(value) {
  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value);
}

/**
 * Resolve an active organization membership from the authenticated user.
 * The organization header is only a selector: it grants no access unless a
 * current active membership and active organization are confirmed by D1.
 *
 * Resource-level ownership/participant checks remain mandatory after this
 * coarse organization context has been resolved.
 */
export async function resolveTenantContext(request, db, authenticatedUser, permission) {
  if (!authenticatedUser?.id) return failure(401, "UNAUTHENTICATED");
  if (!db?.prepare) return failure(503, "TENANT_DATABASE_UNAVAILABLE");

  const organizationId = request?.headers?.get(ORGANIZATION_HEADER);
  if (!validOrganizationId(organizationId)) {
    return failure(400, "ORGANIZATION_CONTEXT_REQUIRED");
  }

  let membership;
  try {
    membership = await db.prepare(
      `SELECT om.id AS membership_id, om.organization_id, om.user_id,
              om.role AS organization_role, o.status AS organization_status,
              om.status AS membership_status
         FROM organization_memberships om
         JOIN organizations o ON o.id = om.organization_id
        WHERE om.user_id = ?
          AND om.organization_id = ?
          AND om.status = 'active'
          AND o.status = 'active'
        LIMIT 1`
    ).bind(authenticatedUser.id, organizationId).first();
  } catch (_) {
    return failure(503, "TENANT_MEMBERSHIP_UNAVAILABLE");
  }

  if (!membership) return failure(403, "ORGANIZATION_MEMBERSHIP_REQUIRED");

  const permissions = ROLE_PERMISSIONS[membership.organization_role] || [];
  if (permission && !permissions.includes(permission)) {
    return failure(403, "ORGANIZATION_PERMISSION_DENIED");
  }

  return {
    ok: true,
    tenant: Object.freeze({
      organization_id: membership.organization_id,
      membership_id: membership.membership_id,
      user_id: authenticatedUser.id,
      role: membership.organization_role,
      permissions
    })
  };
}


const RESOURCE_TYPES = new Set(["business_profile", "client", "intervenant", "mission"]);

/**
 * Verify that a resource has an active, explicit link to the resolved tenant.
 * This check is mandatory in addition to resolveTenantContext before reading
 * or mutating a tenant-owned resource.
 */
export async function resolveTenantResource(db, tenant, resourceType, resourceId) {
  if (!tenant?.organization_id || !tenant?.membership_id) {
    return failure(403, "TENANT_CONTEXT_REQUIRED");
  }
  if (!RESOURCE_TYPES.has(resourceType) ||
      typeof resourceId !== "string" ||
      resourceId.length === 0 ||
      resourceId.length > 128 ||
      !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(resourceId)) {
    return failure(400, "INVALID_TENANT_RESOURCE");
  }
  if (!db?.prepare) return failure(503, "TENANT_DATABASE_UNAVAILABLE");

  try {
    const link = await db.prepare(
      `SELECT id, organization_id, resource_type, resource_id
         FROM organization_resource_links
        WHERE organization_id = ?
          AND resource_type = ?
          AND resource_id = ?
          AND status = 'active'
        LIMIT 1`
    ).bind(tenant.organization_id, resourceType, resourceId).first();
    if (!link) return failure(404, "TENANT_RESOURCE_NOT_FOUND");
    return { ok: true, resource: link };
  } catch (_) {
    return failure(503, "TENANT_RESOURCE_UNAVAILABLE");
  }
}

export { ORGANIZATION_HEADER, ROLE_PERMISSIONS };
