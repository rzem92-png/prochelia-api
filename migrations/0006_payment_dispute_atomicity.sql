-- PROCHÉLIA — atomic payment dispute transition and audit
-- Apply after 0005_payment_runtime_schema.sql and before deploying code that
-- writes opened_by_user_id. This additive migration is intentionally one-shot.
ALTER TABLE payment_disputes ADD COLUMN opened_by_user_id TEXT;

CREATE TRIGGER IF NOT EXISTS trg_payment_dispute_atomic_hold_audit
AFTER INSERT ON payment_disputes
BEGIN
  SELECT CASE WHEN NEW.opened_by_user_id IS NULL OR length(trim(NEW.opened_by_user_id))=0
    THEN RAISE(ABORT,'PAYMENT_DISPUTE_ACTOR_REQUIRED') END;

  UPDATE payment_transactions
    SET status='held',updated_at=CURRENT_TIMESTAMP
    WHERE id=NEW.transaction_id AND status='paid';

  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM payment_transactions
    WHERE id=NEW.transaction_id AND status='held'
  ) THEN RAISE(ABORT,'PAYMENT_DISPUTE_HOLD_ATOMIC_FAILED') END;

  INSERT INTO payment_audit
    (id,event_type,transaction_id,payout_id,mission_id,user_id,result,metadata_json)
  VALUES (
    'payment-dispute:'||NEW.id,'PAYMENT_DISPUTE_OPENED',NEW.transaction_id,NULL,
    NEW.mission_id,NEW.opened_by_user_id,'OK',
    json_object('amount_cents',NEW.amount_cents,'reason',NEW.reason)
  );

  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM payment_audit
    WHERE id='payment-dispute:'||NEW.id
      AND transaction_id=NEW.transaction_id AND user_id=NEW.opened_by_user_id AND result='OK'
  ) THEN RAISE(ABORT,'PAYMENT_DISPUTE_AUDIT_ATOMIC_FAILED') END;
END;
