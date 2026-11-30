-- BELYBUZ 0025 — invalidate selected tenant context on role or membership move
-- Preview candidate only. No remote migration or tenant activation.
-- Selected context is not authorization, but stale selection should not survive
-- a tenant membership's role or tenant identity change.

CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_invalidate_context_role_or_move
AFTER UPDATE OF tenant_id, role ON tenant_memberships
WHEN NEW.tenant_id <> OLD.tenant_id OR NEW.role <> OLD.role
BEGIN
  DELETE FROM tenant_session_context
  WHERE session_id IN (
    SELECT id FROM sessions WHERE user_id = OLD.user_id
  )
    AND tenant_id IN (OLD.tenant_id, NEW.tenant_id);
END;
