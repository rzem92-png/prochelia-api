-- BELYBUZ 0025 — invalidate selected tenant context on role, identity or membership move
-- Preview candidate only. No remote migration or tenant activation.
-- Selected context is not authorization, but stale selection should not survive
-- a tenant membership's role, member identity or tenant identity change.

CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_invalidate_context_role_or_move
AFTER UPDATE OF tenant_id, role, user_id ON tenant_memberships
WHEN NEW.tenant_id <> OLD.tenant_id OR NEW.role <> OLD.role OR NEW.user_id <> OLD.user_id
BEGIN
  DELETE FROM tenant_session_context
  WHERE session_id IN (
    SELECT id FROM sessions WHERE user_id IN (OLD.user_id, NEW.user_id)
  )
    AND tenant_id IN (OLD.tenant_id, NEW.tenant_id);
END;
