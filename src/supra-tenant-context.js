// Resolve organization only from the authenticated session user and active membership.
// Client-controlled tenant IDs are never accepted as authorization input.
export async function resolveSupraTenantContext(env, auth) {
  const userId = auth?.user?.id;
  const sessionId = auth?.session_id;
  if (typeof userId !== "string" || !userId || typeof sessionId !== "string" || !sessionId) return { ok:false, status:401, error:"UNAUTHENTICATED" };
  if (String(auth?.user?.role || "").toLowerCase() !== "gerante") return { ok:false, status:403, error:"GERANTE_ROLE_REQUIRED" };
  if (!env?.DB?.prepare) return { ok:false, status:503, error:"TENANT_CONTEXT_UNAVAILABLE" };
  try {
    const result = await env.DB.prepare("SELECT o.id AS tenant_id, o.display_name AS tenant_name, m.id AS membership_id, m.role AS membership_role FROM sessions s JOIN organization_memberships m ON m.user_id=s.user_id JOIN organizations o ON o.id=m.organization_id WHERE s.id=? AND s.user_id=? AND s.expires_at>CURRENT_TIMESTAMP AND m.status='active' AND o.status='active' AND m.role IN ('OWNER','MANAGER') ORDER BY o.id LIMIT 2").bind(sessionId,userId).all();
    if (result?.success !== true || !Array.isArray(result.results)) return { ok:false, status:503, error:"TENANT_CONTEXT_UNAVAILABLE" };
    if (result.results.length === 0) return { ok:false, status:403, error:"ACTIVE_MANAGER_MEMBERSHIP_REQUIRED" };
    if (result.results.length > 1) return { ok:false, status:409, error:"TENANT_SELECTION_REQUIRED" };
    const row=result.results[0];
    if (typeof row.tenant_id !== "string" || !row.tenant_id || !["OWNER","MANAGER"].includes(row.membership_role)) return { ok:false, status:403, error:"TENANT_MEMBERSHIP_INVALID" };
    return { ok:true, tenant:{id:row.tenant_id,name:row.tenant_name,membershipId:row.membership_id,role:row.membership_role} };
  } catch { return { ok:false, status:503, error:"TENANT_CONTEXT_UNAVAILABLE" }; }
}
