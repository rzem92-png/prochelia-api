-- PROCHÉLIA — payment runtime schema v1
-- Additive/idempotent migration. Does not create accounts, missions or payment records.
-- Never run automatically from GET handlers. Review and apply explicitly per environment.

CREATE TABLE IF NOT EXISTS payment_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  provider_account_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  onboarding_status TEXT NOT NULL DEFAULT 'required',
  payouts_enabled INTEGER NOT NULL DEFAULT 0,
  charges_enabled INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EUR',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  currency TEXT NOT NULL DEFAULT 'EUR',
  available_cents INTEGER NOT NULL DEFAULT 0,
  pending_cents INTEGER NOT NULL DEFAULT 0,
  paid_cents INTEGER NOT NULL DEFAULT 0,
  reserved_cents INTEGER NOT NULL DEFAULT 0,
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
CREATE INDEX IF NOT EXISTS idx_payout_user ON payout_requests(user_id,status,requested_at);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  signature_valid INTEGER NOT NULL DEFAULT 0,
  processed INTEGER NOT NULL DEFAULT 0,
  payload_hash TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TEXT,
  UNIQUE(provider,event_id)
);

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

-- Non-financial, verified webhook receipt and its audit row are one SQLite statement.
CREATE TRIGGER IF NOT EXISTS trg_payment_webhook_validate_insert
BEFORE INSERT ON payment_webhook_events
BEGIN
  SELECT CASE WHEN NEW.signature_valid<>1 OR NEW.event_type NOT IN ('account.updated','customer.updated')
      OR NEW.processed<>0 OR NEW.processed_at IS NOT NULL
    THEN RAISE(ABORT,'PAYMENT_WEBHOOK_EVENT_NOT_ALLOWED') END;
  SELECT CASE WHEN length(trim(NEW.provider))=0 OR length(NEW.provider)>64
      OR length(trim(NEW.event_id))=0 OR length(NEW.event_id)>200
    THEN RAISE(ABORT,'PAYMENT_WEBHOOK_IDENTITY_INVALID') END;
  SELECT CASE WHEN NEW.payload_hash IS NULL OR length(NEW.payload_hash)<>43
      OR NEW.payload_hash GLOB '*[^A-Za-z0-9_-]*'
    THEN RAISE(ABORT,'PAYMENT_WEBHOOK_PAYLOAD_HASH_INVALID') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_webhook_atomic_processed_audit
AFTER INSERT ON payment_webhook_events
BEGIN
  UPDATE payment_webhook_events SET processed=1,processed_at=CURRENT_TIMESTAMP
    WHERE id=NEW.id AND processed=0;
  SELECT CASE WHEN changes()<>1
    THEN RAISE(ABORT,'PAYMENT_WEBHOOK_PROCESSING_ATOMIC_FAILED') END;
  INSERT INTO payment_audit
    (id,event_type,transaction_id,payout_id,mission_id,user_id,result,metadata_json)
  VALUES (
    'psp-webhook:'||NEW.provider||':'||NEW.event_id,'PSP_WEBHOOK_PROCESSED',NULL,NULL,NULL,NULL,'OK',
    json_object('provider',NEW.provider,'event_id',NEW.event_id,'event_type',NEW.event_type,'payload_hash',NEW.payload_hash)
  );
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM payment_audit
    WHERE id='psp-webhook:'||NEW.provider||':'||NEW.event_id
      AND event_type='PSP_WEBHOOK_PROCESSED' AND result='OK'
  ) THEN RAISE(ABORT,'PAYMENT_WEBHOOK_AUDIT_ATOMIC_FAILED') END;
END;

-- Wallet ledger is append-only and idempotent; ledger rows update wallet balances atomically.
CREATE TABLE IF NOT EXISTS payment_wallet_ledger (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  transaction_id TEXT,
  payout_id TEXT,
  user_id TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  available_delta_cents INTEGER NOT NULL DEFAULT 0,
  pending_delta_cents INTEGER NOT NULL DEFAULT 0,
  reserved_delta_cents INTEGER NOT NULL DEFAULT 0,
  paid_delta_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EUR',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_user_date ON payment_wallet_ledger(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_tx ON payment_wallet_ledger(transaction_id,entry_type);

CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_require_wallet
BEFORE INSERT ON payment_wallet_ledger
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency
    ) THEN RAISE(ABORT,'PAYMENT_WALLET_NOT_FOUND_OR_CURRENCY_MISMATCH')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_guard_balances
BEFORE INSERT ON payment_wallet_ledger
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM wallets WHERE user_id=NEW.user_id)
      THEN RAISE(ABORT,'PAYMENT_WALLET_NOT_FOUND')
    WHEN typeof((SELECT available_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.available_delta_cents) <> 'integer'
      OR typeof((SELECT pending_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.pending_delta_cents) <> 'integer'
      OR typeof((SELECT reserved_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.reserved_delta_cents) <> 'integer'
      OR typeof((SELECT paid_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.paid_delta_cents) <> 'integer'
      THEN RAISE(ABORT,'PAYMENT_WALLET_INTEGER_OVERFLOW')
    WHEN (SELECT pending_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.pending_delta_cents < 0
      OR (SELECT reserved_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.reserved_delta_cents < 0
      OR (SELECT paid_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.paid_delta_cents < 0
      THEN RAISE(ABORT,'PAYMENT_WALLET_NEGATIVE_PROTECTED_BALANCE')
    WHEN NEW.entry_type='PAYOUT_RESERVED'
      AND (SELECT available_cents FROM wallets WHERE user_id=NEW.user_id)+NEW.available_delta_cents < 0
      THEN RAISE(ABORT,'PAYMENT_WALLET_INSUFFICIENT_AVAILABLE_BALANCE')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_payout_reserve_guard
BEFORE INSERT ON payment_wallet_ledger
WHEN NEW.entry_type='PAYOUT_RESERVED'
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM wallets
      WHERE user_id=NEW.user_id AND currency=NEW.currency
        AND available_cents+NEW.available_delta_cents>=0
    ) THEN RAISE(ABORT,'PAYMENT_WALLET_INSUFFICIENT_AVAILABLE_BALANCE')
  END;
END;

-- Every ledger entry must preserve a non-negative available balance.
-- Keep this invariant in SQLite so callers cannot bypass it with a different entry_type.
CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_available_balance_guard
BEFORE INSERT ON payment_wallet_ledger
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM wallets
      WHERE user_id=NEW.user_id
        AND currency=NEW.currency
        AND available_cents+NEW.available_delta_cents>=0
    ) THEN RAISE(ABORT,'PAYMENT_WALLET_NEGATIVE_AVAILABLE_BALANCE')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_apply
AFTER INSERT ON payment_wallet_ledger
BEGIN
  UPDATE wallets SET
    available_cents=available_cents+NEW.available_delta_cents,
    pending_cents=pending_cents+NEW.pending_delta_cents,
    reserved_cents=reserved_cents+NEW.reserved_delta_cents,
    paid_cents=paid_cents+NEW.paid_delta_cents,
    updated_at=CURRENT_TIMESTAMP
  WHERE user_id=NEW.user_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_no_update
BEFORE UPDATE ON payment_wallet_ledger
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_WALLET_LEDGER_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_wallet_ledger_no_delete
BEFORE DELETE ON payment_wallet_ledger
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_WALLET_LEDGER_IMMUTABLE');
END;

-- Enforce payout invariants in SQLite too; API validation is not a security boundary.
CREATE TRIGGER IF NOT EXISTS trg_payout_request_validate_insert
BEFORE INSERT ON payout_requests
BEGIN
  SELECT CASE WHEN typeof(NEW.amount_cents)<>'integer' OR NEW.amount_cents<=0
    THEN RAISE(ABORT,'PAYOUT_AMOUNT_MUST_BE_POSITIVE_INTEGER') END;
  SELECT CASE WHEN NEW.currency<>'EUR'
    THEN RAISE(ABORT,'PAYOUT_CURRENCY_UNSUPPORTED') END;
  SELECT CASE WHEN NEW.mode NOT IN ('standard','express')
    THEN RAISE(ABORT,'PAYOUT_MODE_INVALID') END;
  SELECT CASE WHEN length(trim(NEW.id))=0 OR length(trim(NEW.user_id))=0
      OR length(trim(NEW.wallet_id))=0 OR length(trim(NEW.idempotency_key))=0
      OR length(NEW.idempotency_key)>200
    THEN RAISE(ABORT,'PAYOUT_IDENTITY_INVALID') END;
END;

-- A payout request, its immutable reservation ledger entry, and its audit row
-- are one SQLite statement via this trigger. RAISE(ABORT) rolls back the parent
-- INSERT and all trigger side effects if any mandatory child row is absent.
CREATE TRIGGER IF NOT EXISTS trg_payout_request_atomic_ledger_audit
AFTER INSERT ON payout_requests
BEGIN
  INSERT INTO payment_wallet_ledger
    (id,idempotency_key,transaction_id,payout_id,user_id,entry_type,
     available_delta_cents,pending_delta_cents,reserved_delta_cents,paid_delta_cents,currency,metadata_json)
  SELECT 'payout-ledger:'||NEW.id,'payout-reserve:'||NEW.idempotency_key,NULL,
    NEW.id,NEW.user_id,'PAYOUT_RESERVED',-NEW.amount_cents,0,NEW.amount_cents,0,
    NEW.currency,json_object('amount_cents',NEW.amount_cents,'mode',NEW.mode)
  FROM wallets w
  WHERE w.id=NEW.wallet_id AND w.user_id=NEW.user_id
    AND w.currency=NEW.currency AND w.available_cents>=NEW.amount_cents;

  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM payment_wallet_ledger
    WHERE payout_id=NEW.id AND user_id=NEW.user_id
      AND idempotency_key='payout-reserve:'||NEW.idempotency_key
  ) THEN RAISE(ABORT,'PAYOUT_LEDGER_ATOMIC_INSERT_FAILED') END;

  INSERT INTO payment_audit
    (id,event_type,transaction_id,payout_id,mission_id,user_id,result,metadata_json)
  SELECT 'payout-request:'||NEW.idempotency_key,'PAYOUT_REQUESTED',NULL,NEW.id,NULL,
    NEW.user_id,'OK',json_object('amount_cents',NEW.amount_cents,'mode',NEW.mode)
  WHERE EXISTS (
    SELECT 1 FROM payment_wallet_ledger
    WHERE payout_id=NEW.id AND user_id=NEW.user_id
      AND idempotency_key='payout-reserve:'||NEW.idempotency_key
  );

  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM payment_audit
    WHERE id='payout-request:'||NEW.idempotency_key
      AND payout_id=NEW.id AND user_id=NEW.user_id AND result='OK'
  ) THEN RAISE(ABORT,'PAYOUT_AUDIT_ATOMIC_INSERT_FAILED') END;
END;
