-- IMPULSION missions and TRACE private evidence metadata.
-- Canonical Preview migration 0042: original application migration 0037.
CREATE TABLE IF NOT EXISTS experience_missions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  objective TEXT NOT NULL CHECK (length(objective) BETWEEN 1 AND 2000),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','in_progress','submitted','completed','cancelled')),
  success_criteria_json TEXT NOT NULL CHECK (json_valid(success_criteria_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_experience_missions_tenant_status
  ON experience_missions (tenant_id, status, updated_at);
CREATE INDEX IF NOT EXISTS idx_experience_missions_owner
  ON experience_missions (tenant_id, owner_user_id, created_at);

CREATE TABLE IF NOT EXISTS experience_evidence (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  submitted_by_user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 1 AND 500),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','participants','public')),
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','accepted','rejected','disputed')),
  reviewed_by_user_id TEXT,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  FOREIGN KEY (tenant_id, mission_id) REFERENCES experience_missions (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_experience_evidence_scope
  ON experience_evidence (tenant_id, mission_id, submitted_at);
