-- Preserve the verified webhook evidence. Only the atomic processing marker
-- may move once from unprocessed to processed; identity and payload stay fixed.
CREATE TRIGGER IF NOT EXISTS trg_payment_webhook_guard_update
BEFORE UPDATE ON payment_webhook_events
WHEN NOT (
  OLD.processed=0 AND NEW.processed=1
  AND OLD.processed_at IS NULL AND NEW.processed_at IS NOT NULL
  AND NEW.id IS OLD.id
  AND NEW.provider IS OLD.provider
  AND NEW.event_id IS OLD.event_id
  AND NEW.event_type IS OLD.event_type
  AND NEW.signature_valid IS OLD.signature_valid
  AND NEW.payload_hash IS OLD.payload_hash
  AND NEW.received_at IS OLD.received_at
)
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_WEBHOOK_EVENT_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_payment_webhook_no_delete
BEFORE DELETE ON payment_webhook_events
BEGIN
  SELECT RAISE(ABORT,'PAYMENT_WEBHOOK_EVENT_IMMUTABLE');
END;
