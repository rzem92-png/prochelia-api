-- BELYBUZ specialist-agent orchestration foundation.
-- Additive only: does not alter or delete existing business data.
CREATE TABLE IF NOT EXISTS belybuz_agent_tasks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED','RUNNING','WAITING_APPROVAL','COMPLETED','FAILED','CANCELLED')),
  priority TEXT NOT NULL DEFAULT 'NORMAL'
    CHECK (priority IN ('LOW','NORMAL','HIGH')),
  approval_required INTEGER NOT NULL DEFAULT 0 CHECK (approval_required IN (0,1)),
  result_json TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_belybuz_agent_tasks_tenant_status
  ON belybuz_agent_tasks(tenant_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_belybuz_agent_tasks_agent_status
  ON belybuz_agent_tasks(agent_id,status,created_at);

CREATE TABLE IF NOT EXISTS belybuz_agent_decisions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('GO','CONDITIONAL_GO','NO_GO')),
  blockers_json TEXT NOT NULL DEFAULT '[]',
  conditions_json TEXT NOT NULL DEFAULT '[]',
  evidence_json TEXT NOT NULL DEFAULT '{}',
  decided_by TEXT NOT NULL DEFAULT 'NEXUS_SUPRA',
  human_approval_required INTEGER NOT NULL DEFAULT 0 CHECK (human_approval_required IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(task_id) REFERENCES belybuz_agent_tasks(id)
);
CREATE INDEX IF NOT EXISTS idx_belybuz_agent_decisions_tenant_date
  ON belybuz_agent_decisions(tenant_id,created_at);

CREATE TABLE IF NOT EXISTS belybuz_agent_audit_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('USER','AGENT','SYSTEM')),
  actor_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_belybuz_agent_audit_tenant_date
  ON belybuz_agent_audit_events(tenant_id,created_at);
