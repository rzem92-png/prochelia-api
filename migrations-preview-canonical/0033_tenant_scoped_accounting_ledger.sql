-- BELYBUZ 0033 — tenant-scoped immutable double-entry accounting ledger.
-- Preview candidate only. No runtime DDL, route activation or remote migration.
-- Depends on the canonical tenants/users tables from migrations 0000–0032.

CREATE TABLE IF NOT EXISTS accounting_entities (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  legal_name TEXT NOT NULL CHECK (length(trim(legal_name)) BETWEEN 2 AND 200),
  country_code TEXT NOT NULL CHECK (country_code GLOB '[A-Z][A-Z]'),
  base_currency TEXT NOT NULL CHECK (base_currency GLOB '[A-Z][A-Z][A-Z]'),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, tenant_id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_accounting_entities_tenant_status
  ON accounting_entities(tenant_id, status);

CREATE TRIGGER IF NOT EXISTS trg_accounting_entity_insert_active_tenant
BEFORE INSERT ON accounting_entities
WHEN NOT EXISTS (SELECT 1 FROM tenants t WHERE t.id = NEW.tenant_id AND t.status = 'ACTIVE')
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_TENANT_NOT_ACTIVE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_entity_reactivate_active_tenant
BEFORE UPDATE OF status ON accounting_entities
WHEN NEW.status = 'ACTIVE'
  AND NOT EXISTS (SELECT 1 FROM tenants t WHERE t.id = NEW.tenant_id AND t.status = 'ACTIVE')
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_TENANT_NOT_ACTIVE');
END;

CREATE TABLE IF NOT EXISTS accounting_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  account_code TEXT NOT NULL CHECK (length(trim(account_code)) BETWEEN 1 AND 40),
  account_name TEXT NOT NULL CHECK (length(trim(account_name)) BETWEEN 1 AND 200),
  account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (entity_id, account_code),
  UNIQUE (id, tenant_id, entity_id),
  FOREIGN KEY (entity_id, tenant_id) REFERENCES accounting_entities(id, tenant_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_accounting_accounts_tenant_entity_active
  ON accounting_accounts(tenant_id, entity_id, is_active);

CREATE TRIGGER IF NOT EXISTS trg_accounting_account_insert_active_entity
BEFORE INSERT ON accounting_accounts
WHEN NOT EXISTS (
  SELECT 1 FROM accounting_entities e
  JOIN tenants t ON t.id = e.tenant_id
   WHERE e.id = NEW.entity_id AND e.tenant_id = NEW.tenant_id
     AND e.status = 'ACTIVE' AND t.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_account_update_active_entity
BEFORE UPDATE OF tenant_id, entity_id ON accounting_accounts
WHEN NOT EXISTS (
  SELECT 1 FROM accounting_entities e
  JOIN tenants t ON t.id = e.tenant_id
   WHERE e.id = NEW.entity_id AND e.tenant_id = NEW.tenant_id
     AND e.status = 'ACTIVE' AND t.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE');
END;

CREATE TABLE IF NOT EXISTS accounting_journals (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  journal_code TEXT NOT NULL CHECK (length(trim(journal_code)) BETWEEN 1 AND 40),
  journal_date TEXT NOT NULL CHECK (date(journal_date) IS NOT NULL AND date(journal_date) = journal_date),
  currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  source_type TEXT NOT NULL CHECK (source_type IN ('MANUAL', 'ADJUSTMENT', 'REVERSAL')),
  source_id TEXT NOT NULL CHECK (length(trim(source_id)) BETWEEN 1 AND 200),
  idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 200),
  description TEXT CHECK (description IS NULL OR length(description) <= 500),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED')),
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  posted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  posted_at TEXT,
  reversal_of_journal_id TEXT,
  CHECK (
    (status = 'DRAFT' AND posted_by IS NULL AND posted_at IS NULL) OR
    (status = 'POSTED' AND posted_by IS NOT NULL AND posted_at IS NOT NULL)
  ),
  CHECK ((source_type = 'REVERSAL') = (reversal_of_journal_id IS NOT NULL)),
  UNIQUE (tenant_id, idempotency_key),
  UNIQUE (id, tenant_id, entity_id),
  FOREIGN KEY (entity_id, tenant_id) REFERENCES accounting_entities(id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (reversal_of_journal_id, tenant_id, entity_id)
    REFERENCES accounting_journals(id, tenant_id, entity_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_accounting_journals_tenant_entity_date
  ON accounting_journals(tenant_id, entity_id, journal_date, status);
CREATE INDEX IF NOT EXISTS idx_accounting_journals_tenant_source
  ON accounting_journals(tenant_id, source_type, source_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounting_journals_one_posted_reversal
  ON accounting_journals(reversal_of_journal_id)
  WHERE reversal_of_journal_id IS NOT NULL AND status = 'POSTED';

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_insert_active_entity
BEFORE INSERT ON accounting_journals
WHEN NOT EXISTS (
  SELECT 1 FROM accounting_entities e
  JOIN tenants t ON t.id = e.tenant_id
   WHERE e.id = NEW.entity_id AND e.tenant_id = NEW.tenant_id
     AND e.status = 'ACTIVE' AND t.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE');
END;

CREATE TABLE IF NOT EXISTS accounting_journal_lines (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  journal_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  line_number INTEGER NOT NULL CHECK (typeof(line_number) = 'integer' AND line_number BETWEEN 1 AND 100),
  side TEXT NOT NULL CHECK (side IN ('DEBIT', 'CREDIT')),
  amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
  currency TEXT NOT NULL CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  description TEXT CHECK (description IS NULL OR length(description) <= 300),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (journal_id, line_number),
  FOREIGN KEY (journal_id, tenant_id, entity_id)
    REFERENCES accounting_journals(id, tenant_id, entity_id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, tenant_id, entity_id)
    REFERENCES accounting_accounts(id, tenant_id, entity_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_accounting_lines_tenant_journal
  ON accounting_journal_lines(tenant_id, journal_id, line_number);
CREATE INDEX IF NOT EXISTS idx_accounting_lines_tenant_entity_account
  ON accounting_journal_lines(tenant_id, entity_id, account_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_insert_draft_only
BEFORE INSERT ON accounting_journals
WHEN NEW.status <> 'DRAFT' OR NEW.posted_by IS NOT NULL OR NEW.posted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_MUST_START_AS_DRAFT');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_line_insert_draft_only
BEFORE INSERT ON accounting_journal_lines
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_journals j
     WHERE j.id = NEW.journal_id AND j.tenant_id = NEW.tenant_id
       AND j.entity_id = NEW.entity_id AND j.status = 'DRAFT'
       AND j.currency = NEW.currency
  ) THEN RAISE(ABORT, 'ACCOUNTING_JOURNAL_NOT_DRAFT_OR_SCOPE_MISMATCH') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_accounts a
     WHERE a.id = NEW.account_id AND a.tenant_id = NEW.tenant_id
       AND a.entity_id = NEW.entity_id AND a.is_active = 1
  ) THEN RAISE(ABORT, 'ACCOUNTING_ACCOUNT_INACTIVE_OR_SCOPE_MISMATCH') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_entities e
    JOIN tenants t ON t.id = e.tenant_id
     WHERE e.id = NEW.entity_id AND e.tenant_id = NEW.tenant_id
       AND e.status = 'ACTIVE' AND t.status = 'ACTIVE'
  ) THEN RAISE(ABORT, 'ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_line_update_draft_only
BEFORE UPDATE ON accounting_journal_lines
WHEN NOT EXISTS (
  SELECT 1 FROM accounting_journals j WHERE j.id = OLD.journal_id AND j.status = 'POSTED'
)
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_journals j
     WHERE j.id = NEW.journal_id AND j.tenant_id = NEW.tenant_id
       AND j.entity_id = NEW.entity_id AND j.status = 'DRAFT' AND j.currency = NEW.currency
  ) THEN RAISE(ABORT, 'ACCOUNTING_JOURNAL_NOT_DRAFT_OR_SCOPE_MISMATCH') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_accounts a
     WHERE a.id = NEW.account_id AND a.tenant_id = NEW.tenant_id
       AND a.entity_id = NEW.entity_id AND a.is_active = 1
  ) THEN RAISE(ABORT, 'ACCOUNTING_ACCOUNT_INACTIVE_OR_SCOPE_MISMATCH') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_entities e
    JOIN tenants t ON t.id = e.tenant_id
     WHERE e.id = NEW.entity_id AND e.tenant_id = NEW.tenant_id
       AND e.status = 'ACTIVE' AND t.status = 'ACTIVE'
  ) THEN RAISE(ABORT, 'ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_identity_immutable_with_lines
BEFORE UPDATE OF tenant_id, entity_id, journal_code, journal_date, currency,
  source_type, source_id, idempotency_key, description, created_by, created_at,
  reversal_of_journal_id ON accounting_journals
WHEN EXISTS (SELECT 1 FROM accounting_journal_lines WHERE journal_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'ACCOUNTING_JOURNAL_IDENTITY_IMMUTABLE_WITH_LINES');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_journal_post_guard
BEFORE UPDATE OF status ON accounting_journals
WHEN OLD.status = 'DRAFT' AND NEW.status = 'POSTED'
BEGIN
  SELECT CASE WHEN NEW.posted_by IS NULL OR length(trim(NEW.posted_by)) = 0 OR
    NEW.posted_at IS NULL OR datetime(NEW.posted_at) IS NULL OR
    datetime(NEW.posted_at) > datetime('now') OR NEW.posted_by = NEW.created_by
    THEN RAISE(ABORT, 'ACCOUNTING_POSTING_ACTOR_AND_TIMESTAMP_INVALID') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM accounting_entities e
    JOIN tenants t ON t.id = e.tenant_id
     WHERE e.id = NEW.entity_id AND e.tenant_id = NEW.tenant_id
       AND e.status = 'ACTIVE' AND t.status = 'ACTIVE'
  ) THEN RAISE(ABORT, 'ACCOUNTING_ENTITY_OR_TENANT_NOT_ACTIVE') END;
  SELECT CASE WHEN (SELECT COUNT(*) FROM accounting_journal_lines WHERE journal_id = NEW.id) NOT BETWEEN 2 AND 100
    THEN RAISE(ABORT, 'ACCOUNTING_JOURNAL_REQUIRES_TWO_TO_ONE_HUNDRED_LINES') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1
      FROM accounting_journal_lines l
      LEFT JOIN accounting_accounts a
        ON a.id = l.account_id AND a.tenant_id = l.tenant_id AND a.entity_id = l.entity_id
     WHERE l.journal_id = NEW.id
       AND (
         l.tenant_id <> NEW.tenant_id OR l.entity_id <> NEW.entity_id OR
         l.side NOT IN ('DEBIT', 'CREDIT') OR
         typeof(l.amount_cents) <> 'integer' OR l.amount_cents <= 0 OR
         l.currency <> NEW.currency OR a.id IS NULL OR a.is_active <> 1
       )
  ) THEN RAISE(ABORT, 'ACCOUNTING_JOURNAL_LINE_SCOPE_OR_ACCOUNT_INVALID') END;
  SELECT CASE WHEN
    (SELECT COALESCE(SUM(amount_cents), 0) FROM accounting_journal_lines WHERE journal_id = NEW.id AND side = 'DEBIT')
    !=
    (SELECT COALESCE(SUM(amount_cents), 0) FROM accounting_journal_lines WHERE journal_id = NEW.id AND side = 'CREDIT')
    THEN RAISE(ABORT, 'ACCOUNTING_JOURNAL_NOT_BALANCED') END;
  SELECT CASE WHEN NEW.reversal_of_journal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM accounting_journals original
     WHERE original.id = NEW.reversal_of_journal_id
       AND original.tenant_id = NEW.tenant_id AND original.entity_id = NEW.entity_id
       AND original.currency = NEW.currency AND original.status = 'POSTED'
       AND NOT EXISTS (
         SELECT account_id, amount_cents, currency,
                CASE side WHEN 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END AS side,
                COUNT(*) AS line_count
           FROM accounting_journal_lines
          WHERE journal_id = original.id
          GROUP BY account_id, amount_cents, currency, side
         EXCEPT
         SELECT account_id, amount_cents, currency, side, COUNT(*) AS line_count
           FROM accounting_journal_lines
          WHERE journal_id = NEW.id
          GROUP BY account_id, amount_cents, currency, side
       )
       AND NOT EXISTS (
         SELECT account_id, amount_cents, currency, side, COUNT(*) AS line_count
           FROM accounting_journal_lines
          WHERE journal_id = NEW.id
          GROUP BY account_id, amount_cents, currency, side
         EXCEPT
         SELECT account_id, amount_cents, currency,
                CASE side WHEN 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END AS side,
                COUNT(*) AS line_count
           FROM accounting_journal_lines
          WHERE journal_id = original.id
          GROUP BY account_id, amount_cents, currency, side
       )
  ) THEN RAISE(ABORT, 'ACCOUNTING_REVERSAL_MUST_EXACTLY_MIRROR_POSTED_JOURNAL') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_lines_no_update_posted
BEFORE UPDATE ON accounting_journal_lines
WHEN EXISTS (SELECT 1 FROM accounting_journals WHERE id = OLD.journal_id AND status = 'POSTED')
BEGIN
  SELECT RAISE(ABORT, 'POSTED_ACCOUNTING_LINES_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_lines_no_delete_posted
BEFORE DELETE ON accounting_journal_lines
WHEN EXISTS (SELECT 1 FROM accounting_journals WHERE id = OLD.journal_id AND status = 'POSTED')
BEGIN
  SELECT RAISE(ABORT, 'POSTED_ACCOUNTING_LINES_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_posted_journal_immutable
BEFORE UPDATE ON accounting_journals
WHEN OLD.status = 'POSTED'
BEGIN
  SELECT RAISE(ABORT, 'POSTED_ACCOUNTING_JOURNAL_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_posted_journal_no_delete
BEFORE DELETE ON accounting_journals
WHEN OLD.status = 'POSTED'
BEGIN
  SELECT RAISE(ABORT, 'POSTED_ACCOUNTING_JOURNAL_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_entity_identity_immutable_after_posting
BEFORE UPDATE OF tenant_id, legal_name, country_code, base_currency ON accounting_entities
WHEN EXISTS (
  SELECT 1 FROM accounting_journals
   WHERE entity_id = OLD.id AND tenant_id = OLD.tenant_id AND status = 'POSTED'
)
BEGIN
  SELECT RAISE(ABORT, 'POSTED_ACCOUNTING_ENTITY_IDENTITY_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_accounting_account_classification_immutable_after_posting
BEFORE UPDATE OF tenant_id, entity_id, account_code, account_name, account_type, normal_balance ON accounting_accounts
WHEN EXISTS (
  SELECT 1 FROM accounting_journal_lines l
  JOIN accounting_journals j
    ON j.id = l.journal_id AND j.tenant_id = l.tenant_id AND j.entity_id = l.entity_id
   WHERE l.account_id = OLD.id AND j.status = 'POSTED'
)
BEGIN
  SELECT RAISE(ABORT, 'POSTED_ACCOUNTING_ACCOUNT_CLASSIFICATION_IMMUTABLE');
END;
