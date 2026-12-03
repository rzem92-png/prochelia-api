-- No trusted PSP onboarding or signed account-state synchronization is active.
-- Keep payment accounts pending until that complete flow is implemented.
CREATE TRIGGER IF NOT EXISTS trg_payment_account_pending_only_insert
BEFORE INSERT ON payment_accounts
WHEN NEW.provider_account_id IS NOT NULL
  OR NEW.status<>'pending'
  OR NEW.onboarding_status<>'required'
  OR NEW.payouts_enabled<>0
  OR NEW.charges_enabled<>0
  OR NEW.currency<>'EUR'
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_ACCOUNT_REQUIRES_VERIFIED_PROVIDER_FLOW');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_account_no_update
BEFORE UPDATE ON payment_accounts
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_ACCOUNT_IMMUTABLE_UNTIL_VERIFIED_WEBHOOK');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_account_no_delete
BEFORE DELETE ON payment_accounts
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_ACCOUNT_IMMUTABLE_UNTIL_VERIFIED_WEBHOOK');
END;
