-- BELYBUZ 0029 — immutable tenant identity for memberships
-- Preview candidate only. No remote migration or tenant activation.
-- Moving a membership directly between tenants bypasses invitation, authorization,
-- and audited transfer workflows. Transfer must create a new membership and revoke
-- the prior membership through a separately authorized lifecycle.
CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_tenant_identity_immutable
BEFORE UPDATE OF tenant_id ON tenant_memberships
WHEN NEW.tenant_id IS NOT OLD.tenant_id
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_TENANT_MEMBERSHIP_TENANT_ID');
END;
