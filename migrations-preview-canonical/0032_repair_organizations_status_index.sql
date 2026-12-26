-- BELYBUZ Preview schema repair: migration 0026 was recorded before this
-- required organization status index was present. Keep the repair additive and
-- idempotent; never rebuild or rewrite organization records.
CREATE INDEX IF NOT EXISTS idx_organizations_status
  ON organizations(status, created_at);
