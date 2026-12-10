-- BELYBUZ — ledger trigger semantics hardening.
-- Migration 0026 cannot replace triggers already installed by historical 0004 because it uses IF NOT EXISTS.
-- Recreate all ledger triggers so upgraded databases receive the canonical invariants.
-- Available may be negative for a refund-reversal receivable; pending/reserved/paid may not.
DROP TRIGGER IF EXISTS trg_payment_wallet_ledger_require_wallet;
DROP TRIGGER IF EXISTS trg_payment_wallet_ledger_guard_balances;
DROP TRIGGER IF EXISTS trg_payment_wallet_ledger_apply;
DROP TRIGGER IF EXISTS trg_payment_wallet_ledger_no_update;
DROP TRIGGER IF EXISTS trg_payment_wallet_ledger_no_delete;
CREATE TRIGGER trg_payment_wallet_ledger_require_wallet BEFORE INSERT ON payment_wallet_ledger BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)
 THEN RAISE(ABORT,'PAYMENT_WALLET_NOT_FOUND_OR_CURRENCY_MISMATCH') END;
END;
CREATE TRIGGER trg_payment_wallet_ledger_guard_balances BEFORE INSERT ON payment_wallet_ledger BEGIN
 SELECT CASE
 WHEN NOT EXISTS (SELECT 1 FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency) THEN RAISE(ABORT,'PAYMENT_WALLET_NOT_FOUND')
 WHEN typeof((SELECT available_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.available_delta_cents)<>'integer'
 OR typeof((SELECT pending_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.pending_delta_cents)<>'integer'
 OR typeof((SELECT reserved_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.reserved_delta_cents)<>'integer'
 OR typeof((SELECT paid_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.paid_delta_cents)<>'integer' THEN RAISE(ABORT,'PAYMENT_WALLET_INTEGER_OVERFLOW')
 WHEN (SELECT pending_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.pending_delta_cents<0
 OR (SELECT reserved_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.reserved_delta_cents<0
 OR (SELECT paid_cents FROM wallets WHERE user_id=NEW.user_id AND currency=NEW.currency)+NEW.paid_delta_cents<0 THEN RAISE(ABORT,'PAYMENT_WALLET_NEGATIVE_PROTECTED_BALANCE')
 END;
END;
CREATE TRIGGER trg_payment_wallet_ledger_apply AFTER INSERT ON payment_wallet_ledger BEGIN
 UPDATE wallets SET available_cents=available_cents+NEW.available_delta_cents, pending_cents=pending_cents+NEW.pending_delta_cents,
 reserved_cents=reserved_cents+NEW.reserved_delta_cents, paid_cents=paid_cents+NEW.paid_delta_cents, updated_at=CURRENT_TIMESTAMP
 WHERE user_id=NEW.user_id AND currency=NEW.currency;
END;
CREATE TRIGGER trg_payment_wallet_ledger_no_update BEFORE UPDATE ON payment_wallet_ledger BEGIN SELECT RAISE(ABORT,'PAYMENT_WALLET_LEDGER_IMMUTABLE'); END;
CREATE TRIGGER trg_payment_wallet_ledger_no_delete BEFORE DELETE ON payment_wallet_ledger BEGIN SELECT RAISE(ABORT,'PAYMENT_WALLET_LEDGER_IMMUTABLE'); END;
