-- Tenant-scoped durable advisory plans for NEXUS SUPRA.
-- This stores reviewed plans only. It does not enqueue execution or enable tools.

CREATE TABLE IF NOT EXISTS nexus_advisory_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  requested_by_user_id TEXT NOT NULL,
  domains_json TEXT NOT NULL CHECK (json_valid(domains_json)),
  risk TEXT NOT NULL CHECK (risk IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  plan_json TEXT NOT NULL CHECK (json_valid(plan_json)),
  status TEXT NOT NULL DEFAULT 'ADVISORY_READY'
    CHECK (status IN ('ADVISORY_READY','REVOKED','EXPIRED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (requested_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_nexus_advisory_tasks_tenant_created
  ON nexus_advisory_tasks(tenant_id, created_at DESC, id);

CREATE INDEX IF NOT EXISTS idx_nexus_advisory_tasks_expiry
  ON nexus_advisory_tasks(status, expires_at);

CREATE TRIGGER IF NOT EXISTS trg_nexus_advisory_tasks_immutable
BEFORE UPDATE OF tenant_id, requested_by_user_id, domains_json, risk, plan_json, created_at, expires_at
ON nexus_advisory_tasks
BEGIN
  SELECT RAISE(ABORT, 'NEXUS_ADVISORY_TASK_CONTENT_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_nexus_advisory_tasks_no_delete
BEFORE DELETE ON nexus_advisory_tasks
BEGIN
  SELECT RAISE(ABORT, 'NEXUS_ADVISORY_TASKS_ARE_RETAINED');
END;
