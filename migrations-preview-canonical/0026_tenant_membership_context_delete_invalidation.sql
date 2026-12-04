-- BELYBUZ 0026 — invalidate tenant context when membership is deleted
-- Preview candidate only. No remote migration or tenant activation.
-- Context is not authorization, but stale selection should not remain after membership removal.

CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_invalidate_context_delete
AFTER DELETE ON tenant_memberships
BEGIN
  DELETE FROM tenant_session_context
  WHERE tenant_id = OLD.tenant_id
    AND session_id IN (SELECT id FROM sessions WHERE user_id = OLD.user_id);
END;
