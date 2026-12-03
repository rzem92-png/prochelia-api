-- PROCHÉLIA — scoped idempotency for loyalty point adjustments.
-- Apply once to each isolated environment before enabling the updated loyalty handler.
-- Legacy events remain readable with NULL idempotency metadata.
ALTER TABLE loyalty_events ADD COLUMN actor_id TEXT;
ALTER TABLE loyalty_events ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX idx_loyalty_events_actor_idempotency
  ON loyalty_events(actor_id,idempotency_key)
  WHERE idempotency_key IS NOT NULL;
