-- BELYBUZ 0028 — immutable membership identity
-- Preview candidate only. No remote migration or tenant activation.
-- Member identity changes must be represented by revocation and a new membership,
-- not by rewriting the user_id on an existing membership. This preserves audit
-- continuity and prevents an unreviewed ownership transfer through direct SQL.

CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_user_identity_immutable
BEFORE UPDATE OF user_id ON tenant_memberships
WHEN NEW.user_id IS NOT OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_TENANT_MEMBERSHIP_USER_ID');
END;
