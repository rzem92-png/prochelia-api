-- BELYBUZ invite-only organization onboarding.
-- Public self-registration stays disabled; invitations are created by active OWNER/MANAGER users.
ALTER TABLE users ADD COLUMN adult_confirmed_at TEXT;

CREATE TABLE IF NOT EXISTS organization_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  email TEXT NOT NULL CHECK (email = lower(trim(email))),
  role TEXT NOT NULL CHECK (role IN ('CLIENT','PROVIDER')),
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','ACCEPTED','REVOKED')),
  invited_by_user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_at TEXT,
  revoked_at TEXT,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_org_invitations_org_status_created
  ON organization_invitations(organization_id,status,created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_org_invitations_pending_email
  ON organization_invitations(organization_id,email)
  WHERE status='PENDING';
