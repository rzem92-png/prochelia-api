/**
 * BELYBUZ — canonical organization context resolver.
 * Server-derived identity only. Never trust actor/role/tenant fields from request bodies.
 * Read-only; no schema mutation, backfill, or implicit organization creation.
 */
const ACTIVE_ROLES = new Set(["OWNER", "MANAGER", "FINANCE", "SUPPORT", "CLIENT", "PROVIDER"]);

export async function resolveOrganizationContext({ db, auth, requestedOrganizationId = null }) {
  if (!auth?.user?.id) return { ok: false, status: 401, error: "UNAUTHENTICATED" };
  if (!db?.prepare) return { ok: false, status: 503, error: "TENANT_CONTEXT_UNAVAILABLE" };

  const requested = typeof requestedOrganizationId === "string"
    ? requestedOrganizationId.trim()
    : "";

  try {
    const query = `
      SELECT o.id AS organization_id, o.status AS organization_status,
             m.role AS membership_role, m.status AS membership_status
        FROM organization_memberships m
        JOIN organizations o ON o.id = m.organization_id
       WHERE m.user_id = ?
         AND m.status = 'active'
         AND o.status = 'active'
       ORDER BY o.id
    `;
    const result = await db.prepare(query).bind(auth.user.id).all();
    const memberships = Array.isArray(result?.results) ? result.results : [];

    if (requested) {
      const match = memberships.find(row => row.organization_id === requested);
      if (!match || !ACTIVE_ROLES.has(match.membership_role)) {
        return { ok: false, status: 403, error: "ORGANIZATION_ACCESS_DENIED" };
      }
      return {
        ok: true,
        actorId: auth.user.id,
        organizationId: match.organization_id,
        membershipRole: match.membership_role
      };
    }

    if (memberships.length === 0) {
      return { ok: false, status: 403, error: "ACTIVE_ORGANIZATION_MEMBERSHIP_REQUIRED" };
    }
    if (memberships.length > 1) {
      return { ok: false, status: 409, error: "ORGANIZATION_SELECTION_REQUIRED" };
    }

    const match = memberships[0];
    if (!ACTIVE_ROLES.has(match.membership_role)) {
      return { ok: false, status: 403, error: "ORGANIZATION_ACCESS_DENIED" };
    }
    return {
      ok: true,
      actorId: auth.user.id,
      organizationId: match.organization_id,
      membershipRole: match.membership_role
    };
  } catch {
    // Missing/incompatible schema and D1 failures must never fall back to global access.
    return { ok: false, status: 503, error: "TENANT_CONTEXT_UNAVAILABLE" };
  }
}
