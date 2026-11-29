-- Payment webhook replay and settlement idempotency.
-- Apply only via reviewed migration workflow. No financial records are created.
CREATE TABLE IF NOT EXISTS payment_webhook_claims (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','failed','processed')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  lease_expires_at TEXT NOT NULL,
  claim_token TEXT NOT NULL CHECK (length(trim(claim_token)) BETWEEN 1 AND 128),
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 80),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  PRIMARY KEY(provider,event_id)
);
CREATE TABLE IF NOT EXISTS payment_webhook_settlements (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  transaction_id TEXT,
  payout_id TEXT,
  settlement_type TEXT NOT NULL,
  user_id TEXT,
  amount_cents INTEGER NOT NULL,
  applied INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  applied_at TEXT,
  UNIQUE(provider,event_id,settlement_type)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_settlement_transaction_once
  ON payment_webhook_settlements(transaction_id,settlement_type)
  WHERE transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_settlement_payout_once
  ON payment_webhook_settlements(payout_id,settlement_type)
  WHERE payout_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_webhook_claims_status_lease
  ON payment_webhook_claims(status,lease_expires_at);
CREATE INDEX IF NOT EXISTS idx_webhook_settlements_unapplied
  ON payment_webhook_settlements(applied,created_at);
