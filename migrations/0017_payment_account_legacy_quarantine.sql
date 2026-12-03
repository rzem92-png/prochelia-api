-- Preserve legacy PSP account state for audit, then disable it until a
-- reviewed provider onboarding and signed account-state synchronization exist.
-- This migration does not initiate, cancel, or transfer funds.

CREATE TABLE IF NOT EXISTS payment_account_legacy_quarantine (
  account_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_account_id TEXT,
  prior_status TEXT NOT NULL,
  prior_onboarding_status TEXT NOT NULL,
  prior_payouts_enabled INTEGER NOT NULL,
  prior_charges_enabled INTEGER NOT NULL,
  prior_currency TEXT NOT NULL,
  prior_created_at TEXT NOT NULL,
  prior_updated_at TEXT NOT NULL,
  quarantined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Capture each legacy account once before changing its operational state.
INSERT OR IGNORE INTO payment_account_legacy_quarantine (
  account_id,user_id,provider,provider_account_id,prior_status,
  prior_onboarding_status,prior_payouts_enabled,prior_charges_enabled,
  prior_currency,prior_created_at,prior_updated_at
)
SELECT id,user_id,provider,provider_account_id,status,onboarding_status,
       payouts_enabled,charges_enabled,currency,created_at,updated_at
FROM payment_accounts
WHERE provider_account_id IS NOT NULL
   OR status<>'pending'
   OR onboarding_status<>'required'
   OR payouts_enabled<>0
   OR charges_enabled<>0
   OR currency<>'EUR';

-- The previous migration froze every update. Temporarily replace only that
-- trigger so existing rows can be normalized after their original state is saved.
DROP TRIGGER IF EXISTS trg_payment_account_no_update;

UPDATE payment_accounts
SET provider_account_id=NULL,
    status='pending',
    onboarding_status='required',
    payouts_enabled=0,
    charges_enabled=0,
    currency='EUR',
    updated_at=CURRENT_TIMESTAMP
WHERE provider_account_id IS NOT NULL
   OR status<>'pending'
   OR onboarding_status<>'required'
   OR payouts_enabled<>0
   OR charges_enabled<>0
   OR currency<>'EUR';

CREATE TRIGGER IF NOT EXISTS trg_payment_account_no_update
BEFORE UPDATE ON payment_accounts
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_ACCOUNT_IMMUTABLE_UNTIL_VERIFIED_WEBHOOK');
END;

-- Quarantine is the immutable evidence of the pre-migration account state.
CREATE TRIGGER IF NOT EXISTS trg_payment_account_legacy_quarantine_no_update
BEFORE UPDATE ON payment_account_legacy_quarantine
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_ACCOUNT_QUARANTINE_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_account_legacy_quarantine_no_delete
BEFORE DELETE ON payment_account_legacy_quarantine
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_ACCOUNT_QUARANTINE_APPEND_ONLY');
END;
