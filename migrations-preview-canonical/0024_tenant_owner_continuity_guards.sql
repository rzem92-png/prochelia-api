-- BELYBUZ 0024 — preserve an active tenant owner
-- Preview candidate only. No remote migration or tenant activation.
-- Ownership transfer is safe only after a second active OWNER is established.
-- This guard does not replace server-side authorization or an audited transfer workflow.

CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_preserve_last_owner_update
BEFORE UPDATE OF tenant_id, role, status, user_id ON tenant_memberships
WHEN OLD.role = 'OWNER'
  AND OLD.status = 'ACTIVE'
  AND (
    NEW.tenant_id <> OLD.tenant_id
    OR NEW.role <> 'OWNER'
    OR NEW.status <> 'ACTIVE'
    OR NEW.user_id <> OLD.user_id
  )
  AND (
    SELECT COUNT(*)
      FROM tenant_memberships
     WHERE tenant_id = OLD.tenant_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  ) <= 1
BEGIN
  SELECT RAISE(ABORT, 'TENANT_LAST_ACTIVE_OWNER_REQUIRED');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_preserve_last_owner_delete
BEFORE DELETE ON tenant_memberships
WHEN OLD.role = 'OWNER'
  AND OLD.status = 'ACTIVE'
  AND (
    SELECT COUNT(*)
      FROM tenant_memberships
     WHERE tenant_id = OLD.tenant_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  ) <= 1
BEGIN
  SELECT RAISE(ABORT, 'TENANT_LAST_ACTIVE_OWNER_REQUIRED');
END;
