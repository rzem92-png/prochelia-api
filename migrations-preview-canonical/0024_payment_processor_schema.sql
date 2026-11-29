-- PROCHÉLIA canonical Preview migration 0024 — PSP transaction/payout schema.
-- Consolidated from the reviewed legacy payment processor schema; wallet and
-- append-only ledger remain defined by canonical migration 0004.
-- Additive only. No rows, provider credentials, PSP activation or remote writes.

CREATE TABLE IF NOT EXISTS payment_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL CHECK (length(trim(provider)) BETWEEN 1 AND 64),
  provider_account_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  onboarding_status TEXT NOT NULL DEFAULT 'required',
  payouts_enabled INTEGER NOT NULL DEFAULT 0 CHECK (payouts_enabled IN (0,1)),
  charges_enabled INTEGER NOT NULL DEFAULT 0 CHECK (charges_enabled IN (0,1)),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  mission_id TEXT,
  client_id TEXT,
  intervenant_id TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  gross_cents INTEGER NOT NULL DEFAULT 0 CHECK (gross_cents >= 0),
  commission_cents INTEGER NOT NULL DEFAULT 0 CHECK (commission_cents >= 0),
  provider_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (provider_fee_cents >= 0),
  refund_cents INTEGER NOT NULL DEFAULT 0 CHECK (refund_cents >= 0),
  net_intervenant_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
  provider TEXT,
  provider_payment_id TEXT,
  provider_payout_id TEXT,
  reason TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_mission
  ON payment_transactions(mission_id, created_at);
CREATE INDEX IF NOT EXISTS idx_payment_tx_intervenant
  ON payment_transactions(intervenant_id, status, created_at);

CREATE TABLE IF NOT EXISTS payout_requests (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  wallet_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency GLOB '[A-Z][A-Z][A-Z]'),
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
CREATE INDEX IF NOT EXISTS idx_payout_user
  ON payout_requests(user_id, status, requested_at);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (length(trim(provider)) BETWEEN 1 AND 64),
  event_id TEXT NOT NULL CHECK (length(trim(event_id)) BETWEEN 1 AND 255),
  event_type TEXT NOT NULL CHECK (length(trim(event_type)) BETWEEN 1 AND 128),
  signature_valid INTEGER NOT NULL DEFAULT 0 CHECK (signature_valid IN (0,1)),
  processed INTEGER NOT NULL DEFAULT 0 CHECK (processed IN (0,1)),
  payload_hash TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  UNIQUE(provider, event_id)
);

CREATE TABLE IF NOT EXISTS payment_disputes (
  id TEXT PRIMARY KEY,
  mission_id TEXT,
  transaction_id TEXT,
  client_id TEXT,
  intervenant_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  reason TEXT,
  amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  resolution TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_reconciliation (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  internal_transaction_id TEXT,
  internal_payout_id TEXT,
  amount_cents INTEGER,
  currency TEXT CHECK (currency IS NULL OR currency GLOB '[A-Z][A-Z][A-Z]'),
  status TEXT NOT NULL DEFAULT 'unmatched',
  checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider, external_id)
);

CREATE TABLE IF NOT EXISTS payment_audit (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (length(trim(event_type)) BETWEEN 1 AND 128),
  transaction_id TEXT,
  payout_id TEXT,
  mission_id TEXT,
  user_id TEXT,
  result TEXT NOT NULL CHECK (length(trim(result)) BETWEEN 1 AND 64),
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
