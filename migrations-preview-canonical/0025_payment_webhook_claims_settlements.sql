-- PROCHÉLIA canonical Preview migration 0025 — webhook claims and settlement idempotency.
-- Consolidates legacy 0006/0007. claim_token is present from first install;
-- do not apply ALTER 0007 separately to this canonical chain.
-- Additive only. No financial records or provider integration are activated.

CREATE TABLE IF NOT EXISTS payment_webhook_claims (
  provider TEXT NOT NULL CHECK (length(trim(provider)) BETWEEN 1 AND 64),
  event_id TEXT NOT NULL CHECK (length(trim(event_id)) BETWEEN 1 AND 255),
  payload_hash TEXT NOT NULL CHECK (length(payload_hash) = 43 AND payload_hash NOT GLOB '*[^A-Za-z0-9_-]*'),
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','failed','processed')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  lease_expires_at TEXT NOT NULL,
  claim_token TEXT NOT NULL CHECK (length(trim(claim_token)) BETWEEN 1 AND 128),
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 80),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  PRIMARY KEY (provider,event_id),
  CHECK (status <> 'processed' OR processed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_claims_status_lease
  ON payment_webhook_claims(status,lease_expires_at);

CREATE TABLE IF NOT EXISTS payment_webhook_settlements (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (length(trim(provider)) BETWEEN 1 AND 64),
  event_id TEXT NOT NULL CHECK (length(trim(event_id)) BETWEEN 1 AND 255),
  transaction_id TEXT,
  payout_id TEXT,
  settlement_type TEXT NOT NULL CHECK (settlement_type IN ('transaction_credit','payout_completed','payout_failed','payout_canceled')),
  user_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  applied INTEGER NOT NULL DEFAULT 0 CHECK (applied IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  applied_at TEXT,
  UNIQUE(provider,event_id,settlement_type),
  CHECK ((transaction_id IS NOT NULL AND payout_id IS NULL) OR (transaction_id IS NULL AND payout_id IS NOT NULL)),
  CHECK (applied = 0 OR applied_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_settlement_transaction_once
  ON payment_webhook_settlements(transaction_id,settlement_type)
  WHERE transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_webhook_settlement_payout_once
  ON payment_webhook_settlements(payout_id,settlement_type)
  WHERE payout_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_webhook_settlements_unapplied
  ON payment_webhook_settlements(applied,created_at);
