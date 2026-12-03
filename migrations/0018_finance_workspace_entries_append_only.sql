-- Financial workspace entries are immutable accounting evidence.
-- Corrections must be represented by new compensating entries, never UPDATE/DELETE.
CREATE TABLE IF NOT EXISTS finance_workspace_entries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'IN',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EUR',
  label TEXT,
  reference_type TEXT,
  reference_id TEXT,
  status TEXT NOT NULL DEFAULT 'posted',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TRIGGER IF NOT EXISTS trg_finance_workspace_entries_no_update
BEFORE UPDATE ON finance_workspace_entries
BEGIN
  SELECT RAISE(ABORT,'FINANCE_WORKSPACE_ENTRY_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_finance_workspace_entries_no_delete
BEFORE DELETE ON finance_workspace_entries
BEGIN
  SELECT RAISE(ABORT,'FINANCE_WORKSPACE_ENTRY_APPEND_ONLY');
END;
