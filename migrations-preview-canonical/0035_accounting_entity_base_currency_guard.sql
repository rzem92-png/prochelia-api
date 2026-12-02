-- BELYBUZ 0035 — enforce the entity base currency at every journal boundary.
-- Preview candidate only. No runtime DDL, route activation or remote migration.
-- FX conversion is not supported by the accounting API; database writes must
-- therefore obey the same base-currency rule as the application preflight.

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_currency_matches_entity_insert
BEFORE INSERT ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1 FROM accounting_entities e
   WHERE e.id = NEW.entity_id
     AND e.tenant_id = NEW.tenant_id
     AND e.base_currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CURRENCY_MUST_MATCH_ENTITY_BASE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_currency_matches_entity_update
BEFORE UPDATE OF tenant_id, entity_id, currency ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1 FROM accounting_entities e
   WHERE e.id = NEW.entity_id
     AND e.tenant_id = NEW.tenant_id
     AND e.base_currency = NEW.currency
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CURRENCY_MUST_MATCH_ENTITY_BASE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_currency_matches_entity_post
BEFORE UPDATE OF status ON accounting_journals
WHEN OLD.status = 'DRAFT' AND NEW.status = 'POSTED'
  AND NOT EXISTS (
    SELECT 1 FROM accounting_entities e
     WHERE e.id = NEW.entity_id
       AND e.tenant_id = NEW.tenant_id
       AND e.base_currency = NEW.currency
  )
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_CURRENCY_MUST_MATCH_ENTITY_BASE');
END;
