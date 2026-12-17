-- Durable, tenant- and actor-scoped idempotency journal for visit transitions.
-- The journal is written in the same D1 batch as the visit, audit and outbox changes.
CREATE TABLE IF NOT EXISTS home_service_visit_idempotency (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation = 'VISIT_STATUS'),
  resource_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 200),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  response_json TEXT NOT NULL CHECK (json_valid(response_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, actor_user_id, operation, resource_id, idempotency_key),
  FOREIGN KEY (organization_id, resource_id)
    REFERENCES home_service_visits(organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, actor_user_id)
    REFERENCES organization_memberships(organization_id, user_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_home_service_visit_idempotency_created
  ON home_service_visit_idempotency(organization_id, created_at);
