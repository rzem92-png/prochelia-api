-- BELYBUZ 0036 — bind accounting journal actors and reversal intents to tenant authority.
-- Preview candidate only. No runtime DDL, route activation or remote migration.
-- Draft authors must be active OWNER/ADMIN/BILLING members of the same tenant.
-- Posting requires a distinct active OWNER/ADMIN member of that tenant.
-- One reversal intent (DRAFT or POSTED) is permitted per original posted journal.
-- Run scripts/audit-accounting-reversal-intents.py on an isolated snapshot before
-- applying this index to any non-empty database. Application RBAC remains required.

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_creator_membership_insert
BEFORE INSERT ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1
    FROM tenant_memberships m
    JOIN users u ON u.id = m.user_id AND u.status = 'active'
   WHERE m.tenant_id = NEW.tenant_id
     AND m.user_id = NEW.created_by
     AND m.status = 'ACTIVE'
     AND m.role IN ('OWNER', 'ADMIN', 'BILLING')
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CREATOR_NOT_ACTIVE_TENANT_MEMBER');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_creator_membership_update
BEFORE UPDATE OF tenant_id, created_by ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1
    FROM tenant_memberships m
    JOIN users u ON u.id = m.user_id AND u.status = 'active'
   WHERE m.tenant_id = NEW.tenant_id
     AND m.user_id = NEW.created_by
     AND m.status = 'ACTIVE'
     AND m.role IN ('OWNER', 'ADMIN', 'BILLING')
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CREATOR_NOT_ACTIVE_TENANT_MEMBER');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_poster_membership
BEFORE UPDATE OF status, posted_by, tenant_id ON accounting_journals
WHEN OLD.status = 'DRAFT'
  AND NEW.status = 'POSTED'
  AND NOT EXISTS (
    SELECT 1
      FROM tenant_memberships m
      JOIN users u ON u.id = m.user_id AND u.status = 'active'
     WHERE m.tenant_id = NEW.tenant_id
       AND m.user_id = NEW.posted_by
       AND m.status = 'ACTIVE'
       AND m.role IN ('OWNER', 'ADMIN')
  )
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_POSTER_NOT_ACTIVE_TENANT_OWNER_OR_ADMIN');
END;

-- The accounting event time cannot precede creation of the draft it posts.
-- Keep this invariant in SQLite as well as in any future application preflight.
CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_posted_at_after_created_at
BEFORE UPDATE OF status ON accounting_journals
WHEN OLD.status = 'DRAFT'
  AND NEW.status = 'POSTED'
  AND (
    datetime(NEW.created_at) IS NULL
    OR datetime(NEW.posted_at) IS NULL
    OR datetime(NEW.posted_at) < datetime(NEW.created_at)
  )
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_POSTED_AT_PRECEDES_CREATED_AT');
END;

DROP INDEX IF EXISTS idx_accounting_journals_one_posted_reversal;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounting_journals_one_reversal_intent
  ON accounting_journals(reversal_of_journal_id)
  WHERE reversal_of_journal_id IS NOT NULL;
