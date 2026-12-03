-- Wallets start at zero and every later balance must equal the immutable ledger.
-- This prevents direct SQL writes from minting, erasing or reallocating funds.
CREATE TRIGGER IF NOT EXISTS trg_wallet_initial_balance_zero
BEFORE INSERT ON wallets
BEGIN
  SELECT CASE WHEN NEW.currency<>'EUR'
      OR typeof(NEW.available_cents)<>'integer' OR NEW.available_cents<>0
      OR typeof(NEW.pending_cents)<>'integer' OR NEW.pending_cents<>0
      OR typeof(NEW.reserved_cents)<>'integer' OR NEW.reserved_cents<>0
      OR typeof(NEW.paid_cents)<>'integer' OR NEW.paid_cents<>0
    THEN RAISE(ABORT,'PAYMENT_WALLET_INITIAL_BALANCE_MUST_BE_ZERO') END;
END;

CREATE TRIGGER IF NOT EXISTS trg_wallet_balance_ledger_only
BEFORE UPDATE ON wallets
WHEN NOT (
  NEW.id IS OLD.id
  AND NEW.user_id IS OLD.user_id
  AND NEW.currency IS OLD.currency
  AND NEW.created_at IS OLD.created_at
  AND typeof(NEW.available_cents)='integer'
  AND typeof(NEW.pending_cents)='integer'
  AND typeof(NEW.reserved_cents)='integer'
  AND typeof(NEW.paid_cents)='integer'
  AND NEW.available_cents=COALESCE((SELECT SUM(available_delta_cents) FROM payment_wallet_ledger WHERE user_id=OLD.user_id AND currency=OLD.currency),0)
  AND NEW.pending_cents=COALESCE((SELECT SUM(pending_delta_cents) FROM payment_wallet_ledger WHERE user_id=OLD.user_id AND currency=OLD.currency),0)
  AND NEW.reserved_cents=COALESCE((SELECT SUM(reserved_delta_cents) FROM payment_wallet_ledger WHERE user_id=OLD.user_id AND currency=OLD.currency),0)
  AND NEW.paid_cents=COALESCE((SELECT SUM(paid_delta_cents) FROM payment_wallet_ledger WHERE user_id=OLD.user_id AND currency=OLD.currency),0)
)
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_WALLET_BALANCE_LEDGER_MISMATCH');
END;

CREATE TRIGGER IF NOT EXISTS trg_wallet_no_delete
BEFORE DELETE ON wallets
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_WALLET_IMMUTABLE');
END;
