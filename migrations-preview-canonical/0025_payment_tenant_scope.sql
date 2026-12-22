-- BELYBUZ — tenant scope for financial transaction records.
-- Additive only. Existing financial records remain tenant_id NULL until a reviewed,
-- evidence-backed mapping is approved. No backfill and no money movement.
CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  mission_id TEXT,
  client_id TEXT,
  intervenant_id TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  gross_cents INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL DEFAULT 0,
  provider_fee_cents INTEGER NOT NULL DEFAULT 0,
  refund_cents INTEGER NOT NULL DEFAULT 0,
  net_intervenant_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EUR',
  provider TEXT,
  provider_payment_id TEXT,
  provider_payout_id TEXT,
  reason TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE payment_transactions ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_payment_transactions_tenant_id ON payment_transactions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_payment_tx_mission ON payment_transactions(mission_id,created_at);
CREATE INDEX IF NOT EXISTS idx_payment_tx_intervenant ON payment_transactions(intervenant_id,status,created_at);

CREATE TABLE IF NOT EXISTS payout_requests (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  wallet_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  mode TEXT NOT NULL DEFAULT 'standard',
  status TEXT NOT NULL DEFAULT 'requested',
  provider TEXT,
  provider_payout_id TEXT,
  failure_code TEXT,
  failure_message TEXT,
  requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE payout_requests ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_payout_requests_tenant_id ON payout_requests(tenant_id);
CREATE INDEX IF NOT EXISTS idx_payout_user ON payout_requests(user_id,status,requested_at);

CREATE TABLE IF NOT EXISTS payment_disputes (
  id TEXT PRIMARY KEY,
  mission_id TEXT,
  transaction_id TEXT,
  client_id TEXT,
  intervenant_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  reason TEXT,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  resolution TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE payment_disputes ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_payment_disputes_tenant_id ON payment_disputes(tenant_id);

CREATE TABLE IF NOT EXISTS payment_reconciliation (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  internal_transaction_id TEXT,
  internal_payout_id TEXT,
  amount_cents INTEGER,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'unmatched',
  checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider,external_id)
);
ALTER TABLE payment_reconciliation ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_payment_reconciliation_tenant_id ON payment_reconciliation(tenant_id);

CREATE TABLE IF NOT EXISTS payment_audit (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  transaction_id TEXT,
  payout_id TEXT,
  mission_id TEXT,
  user_id TEXT,
  result TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE payment_audit ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_payment_audit_tenant_id ON payment_audit(tenant_id);
