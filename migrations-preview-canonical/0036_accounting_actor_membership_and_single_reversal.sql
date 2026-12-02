-- BELYBUZ 0036 — bind accounting journal actors to active tenant membership.
-- Preview candidate only. No runtime DDL, route activation or remote migration.
-- Draft creation is limited to active OWNER/ADMIN/BILLING members.
-- Posting is limited to a different active OWNER/ADMIN member.
-- A posted journal can have only one reversal intent, including while that
-- reversal remains a DRAFT. This closes the concurrent retry race at SQL level.

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_creator_active_tenant_member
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

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_poster_active_tenant_admin
BEFORE UPDATE OF status ON accounting_journals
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

DROP INDEX IF EXISTS idx_accounting_journals_one_posted_reversal;
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounting_journals_one_reversal_intent
  ON accounting_journals(reversal_of_journal_id)
  WHERE reversal_of_journal_id IS NOT NULL;
