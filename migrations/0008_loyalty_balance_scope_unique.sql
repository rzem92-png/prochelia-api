-- PROCHÉLIA — prevent duplicate loyalty balances for nullable tenant scopes.
-- X'00' is a BLOB sentinel, distinct from every TEXT identifier, including ''.
-- If legacy duplicates exist, index creation fails closed; reconcile them manually
-- with an audited business decision before applying this migration.
CREATE TABLE IF NOT EXISTS loyalty_balances (
  id TEXT PRIMARY KEY,
  client_id TEXT,
  company_id TEXT,
  points INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'STANDARD',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_loyalty_balances_scope_unique
  ON loyalty_balances(COALESCE(client_id, X'00'), COALESCE(company_id, X'00'));
