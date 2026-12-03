-- Disputes may be opened atomically, but must not be resolved or deleted
-- until a dedicated atomic hold-release, ledger and audit lifecycle exists.
CREATE TRIGGER IF NOT EXISTS trg_payment_dispute_no_update
BEFORE UPDATE ON payment_disputes
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_DISPUTE_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_dispute_no_delete
BEFORE DELETE ON payment_disputes
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_DISPUTE_IMMUTABLE');
END;
