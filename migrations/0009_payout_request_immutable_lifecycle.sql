-- Payout requests remain immutable until a dedicated atomic settlement lifecycle exists.
-- This preserves the identity and amount bound to the reservation ledger entry.
CREATE TRIGGER IF NOT EXISTS trg_payout_request_no_update
BEFORE UPDATE ON payout_requests
BEGIN
  SELECT RAISE(ABORT,'PAYOUT_REQUEST_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_payout_request_no_delete
BEFORE DELETE ON payout_requests
BEGIN
  SELECT RAISE(ABORT,'PAYOUT_REQUEST_IMMUTABLE');
END;
