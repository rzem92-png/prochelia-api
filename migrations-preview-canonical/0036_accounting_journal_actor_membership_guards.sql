-- BELYBUZ 0036 — bind accounting journal actors to active tenant authority.
-- Preview candidate only. No runtime DDL, route activation or remote migration.
-- Journal authors must be active OWNER/ADMIN members of the same tenant.
-- Independent posters must also be active OWNER/ADMIN members of that tenant.
-- Application RBAC remains required; these triggers add a database integrity backstop.

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_creator_membership_insert
BEFORE INSERT ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1
    FROM tenant_memberships m
   WHERE m.tenant_id = NEW.tenant_id
     AND m.user_id = NEW.created_by
     AND m.status = 'ACTIVE'
     AND m.role IN ('OWNER', 'ADMIN')
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CREATOR_ACTIVE_OWNER_OR_ADMIN_REQUIRED');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_creator_membership_update
BEFORE UPDATE OF tenant_id, created_by ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1
    FROM tenant_memberships m
   WHERE m.tenant_id = NEW.tenant_id
     AND m.user_id = NEW.created_by
     AND m.status = 'ACTIVE'
     AND m.role IN ('OWNER', 'ADMIN')
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CREATOR_ACTIVE_OWNER_OR_ADMIN_REQUIRED');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_poster_membership
BEFORE UPDATE OF status, posted_by, tenant_id ON accounting_journals
WHEN NEW.status = 'POSTED'
  AND NOT EXISTS (
    SELECT 1
      FROM tenant_memberships m
     WHERE m.tenant_id = NEW.tenant_id
       AND m.user_id = NEW.posted_by
       AND m.status = 'ACTIVE'
       AND m.role IN ('OWNER', 'ADMIN')
  )
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_POSTER_ACTIVE_OWNER_OR_ADMIN_REQUIRED');
END;
