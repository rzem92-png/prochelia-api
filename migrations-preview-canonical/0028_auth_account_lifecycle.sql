-- BELYBUZ account lifecycle foundation.
-- Additive schema only: no credentials, OTPs, tokens, or sessions are created here.
-- Runtime routes must hash codes/tokens, enforce single-use transitions, and fail closed
-- until a transactional email provider and its secrets are configured in Preview.

ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE users ADD COLUMN password_changed_at TEXT;
ALTER TABLE users ADD COLUMN must_reset_password INTEGER NOT NULL DEFAULT 0
  CHECK (must_reset_password IN (0, 1));
ALTER TABLE users ADD COLUMN disabled_at TEXT;

ALTER TABLE sessions ADD COLUMN family_id TEXT;
ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;
ALTER TABLE sessions ADD COLUMN idle_expires_at TEXT;
ALTER TABLE sessions ADD COLUMN revoked_at TEXT;
ALTER TABLE sessions ADD COLUMN revoke_reason TEXT;
ALTER TABLE sessions ADD COLUMN rotated_from_session_id TEXT;

CREATE TABLE IF NOT EXISTS auth_session_families (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT,
  revoke_reason TEXT,
  ip_hash TEXT,
  user_agent_hash TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_session_families_user_active
  ON auth_session_families(user_id, revoked_at, last_used_at DESC);

CREATE INDEX IF NOT EXISTS idx_sessions_family_active
  ON sessions(family_id, revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS auth_email_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN (
    'OWNER_ACTIVATION',
    'EMAIL_VERIFICATION',
    'PASSWORD_RESET',
    'LOGIN_MFA',
    'INVITATION_ACCEPT',
    'EMAIL_CHANGE'
  )),
  email TEXT NOT NULL,
  user_id TEXT,
  organization_id TEXT,
  code_hash TEXT NOT NULL,
  token_hash TEXT,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),
  request_ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_email_challenges_lookup
  ON auth_email_challenges(email, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_email_challenges_expiry
  ON auth_email_challenges(expires_at, consumed_at, delivery_status);

CREATE TABLE IF NOT EXISTS auth_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('MANAGER', 'FINANCE', 'SUPPORT', 'CLIENT', 'PROVIDER')),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  invited_by_user_id TEXT NOT NULL,
  accepted_by_user_id TEXT,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id),
  FOREIGN KEY (accepted_by_user_id) REFERENCES users(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_invitations_pending_email
  ON auth_invitations(organization_id, email)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_auth_invitations_expiry
  ON auth_invitations(status, expires_at);

CREATE TABLE IF NOT EXISTS auth_audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT,
  subject_user_id TEXT,
  organization_id TEXT,
  event_type TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'FAILED', 'PENDING')),
  details_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(details_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (actor_user_id) REFERENCES users(id),
  FOREIGN KEY (subject_user_id) REFERENCES users(id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
);

CREATE INDEX IF NOT EXISTS idx_auth_audit_subject_created
  ON auth_audit_events(subject_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_audit_org_created
  ON auth_audit_events(organization_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_auth_audit_events_no_update
BEFORE UPDATE ON auth_audit_events
BEGIN
  SELECT RAISE(ABORT, 'AUTH_AUDIT_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_auth_audit_events_no_delete
BEFORE DELETE ON auth_audit_events
BEGIN
  SELECT RAISE(ABORT, 'AUTH_AUDIT_APPEND_ONLY');
END;
