-- PROCHÉLIA — scoped idempotency for loyalty point adjustments.
-- Create the legacy-compatible base table when operational schema has not been initialized yet.
CREATE TABLE IF NOT EXISTS loyalty_events (
  id TEXT PRIMARY KEY, client_id TEXT, company_id TEXT, event_type TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0, amount_cents INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Apply once to each isolated environment before enabling the updated loyalty handler.
-- Legacy events remain readable with NULL idempotency metadata.
ALTER TABLE loyalty_events ADD COLUMN actor_id TEXT;
ALTER TABLE loyalty_events ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX idx_loyalty_events_actor_idempotency
  ON loyalty_events(actor_id,idempotency_key)
  WHERE idempotency_key IS NOT NULL;
