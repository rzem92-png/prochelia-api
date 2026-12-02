-- BELYBUZ 0033 — preserve an active owner for every active tenant.
-- Additive integrity triggers only. No backfill and no tenant assignment.
-- Existing ownerless active tenants must be identified by a separate read-only audit.

CREATE TRIGGER IF NOT EXISTS trg_tenant_keep_active_owner_on_membership_update
BEFORE UPDATE OF role, status ON tenant_memberships
WHEN OLD.role = 'OWNER'
  AND OLD.status = 'ACTIVE'
  AND (NEW.role <> 'OWNER' OR NEW.status <> 'ACTIVE')
  AND EXISTS (
    SELECT 1 FROM tenants t
    WHERE t.id = OLD.tenant_id AND t.status = 'ACTIVE'
  )
  AND NOT EXISTS (
    SELECT 1 FROM tenant_memberships m
    WHERE m.tenant_id = OLD.tenant_id
      AND m.id <> OLD.id
      AND m.role = 'OWNER'
      AND m.status = 'ACTIVE'
  )
BEGIN
  SELECT RAISE(ABORT, 'ACTIVE_TENANT_REQUIRES_ACTIVE_OWNER');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_keep_active_owner_on_membership_delete
BEFORE DELETE ON tenant_memberships
WHEN OLD.role = 'OWNER'
  AND OLD.status = 'ACTIVE'
  AND EXISTS (
    SELECT 1 FROM tenants t
    WHERE t.id = OLD.tenant_id AND t.status = 'ACTIVE'
  )
  AND NOT EXISTS (
    SELECT 1 FROM tenant_memberships m
    WHERE m.tenant_id = OLD.tenant_id
      AND m.id <> OLD.id
      AND m.role = 'OWNER'
      AND m.status = 'ACTIVE'
  )
BEGIN
  SELECT RAISE(ABORT, 'ACTIVE_TENANT_REQUIRES_ACTIVE_OWNER');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_reactivation_requires_active_owner
BEFORE UPDATE OF status ON tenants
WHEN NEW.status = 'ACTIVE'
  AND OLD.status <> 'ACTIVE'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_memberships m
    WHERE m.tenant_id = NEW.id
      AND m.role = 'OWNER'
      AND m.status = 'ACTIVE'
  )
BEGIN
  SELECT RAISE(ABORT, 'TENANT_REACTIVATION_REQUIRES_ACTIVE_OWNER');
END;
