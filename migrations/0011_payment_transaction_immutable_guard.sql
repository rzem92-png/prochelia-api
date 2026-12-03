-- Payment transaction rows are immutable except the paid -> held transition
-- atomically initiated by a valid open dispute.
CREATE TRIGGER IF NOT EXISTS trg_payment_transaction_guard_update
BEFORE UPDATE ON payment_transactions
WHEN NOT (
  OLD.status='paid' AND NEW.status='held'
  AND NEW.id IS OLD.id
  AND NEW.idempotency_key IS OLD.idempotency_key
  AND NEW.mission_id IS OLD.mission_id
  AND NEW.client_id IS OLD.client_id
  AND NEW.intervenant_id IS OLD.intervenant_id
  AND NEW.type IS OLD.type
  AND NEW.gross_cents IS OLD.gross_cents
  AND NEW.commission_cents IS OLD.commission_cents
  AND NEW.provider_fee_cents IS OLD.provider_fee_cents
  AND NEW.refund_cents IS OLD.refund_cents
  AND NEW.net_intervenant_cents IS OLD.net_intervenant_cents
  AND NEW.currency IS OLD.currency
  AND NEW.provider IS OLD.provider
  AND NEW.provider_payment_id IS OLD.provider_payment_id
  AND NEW.provider_payout_id IS OLD.provider_payout_id
  AND NEW.reason IS OLD.reason
  AND NEW.metadata_json IS OLD.metadata_json
  AND NEW.created_at IS OLD.created_at
  AND EXISTS (
    SELECT 1 FROM payment_disputes d
    WHERE d.transaction_id=OLD.id AND d.status='open'
  )
)
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_TRANSACTION_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_transaction_no_delete
BEFORE DELETE ON payment_transactions
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_TRANSACTION_IMMUTABLE');
END;
