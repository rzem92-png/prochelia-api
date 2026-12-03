-- BELYBUZ 0037 — enforce separation of duties and non-future posting time in SQLite.
-- Additive follow-up to 0036; Preview candidate only. No remote migration or route activation.
-- Historical rows must pass the read-only actor-authority preflight before adoption.

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_poster_distinct_from_creator
BEFORE UPDATE OF status, posted_by, tenant_id ON accounting_journals
WHEN OLD.status = 'DRAFT'
  AND NEW.status = 'POSTED'
  AND NEW.posted_by = NEW.created_by
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_POSTER_MUST_DIFFER_FROM_CREATOR');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_posted_at_not_future
BEFORE UPDATE OF status ON accounting_journals
WHEN OLD.status = 'DRAFT'
  AND NEW.status = 'POSTED'
  AND (
    datetime(NEW.posted_at) IS NULL
    OR datetime(NEW.posted_at) > datetime('now')
  )
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_POSTED_AT_INVALID_OR_FUTURE');
END;
