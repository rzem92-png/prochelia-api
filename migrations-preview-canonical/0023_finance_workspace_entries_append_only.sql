-- Financial workspace entries are append-only evidence.
-- This migration follows canonical 0009_finance_workspace_schema.sql.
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
