-- PROCHÉLIA 0023 — tenant/workspace identity foundation (Preview candidate only)
-- Additive schema only. No backfill, no tenant assignment, no route activation.
-- Apply remotely only after a reviewed encrypted backup/restore and human approval.

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('PERSONAL', 'ORGANIZATION')),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 160),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
  country_code TEXT CHECK (
    country_code IS NULL OR (
      length(country_code) = 2
      AND country_code = upper(country_code)
      AND country_code GLOB '[A-Z][A-Z]'
    )
  ),
  created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One personal workspace per creator; organizations may have multiple owners.
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_personal_creator
  ON tenants(created_by_user_id) WHERE kind = 'PERSONAL';
CREATE INDEX IF NOT EXISTS idx_tenants_status_kind
  ON tenants(status, kind);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'MANAGER', 'BILLING', 'MEMBER', 'VIEWER')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  invited_by_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  accepted_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (tenant_id, user_id),
  CHECK (status <> 'ACTIVE' OR accepted_at IS NOT NULL),
  CHECK (status <> 'REVOKED' OR revoked_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user_status
  ON tenant_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant_status
  ON tenant_memberships(tenant_id, status);

-- Invitations store only a hash of a random token. OWNER invitations are intentionally
-- excluded; ownership transfer requires a separately reviewed, audited workflow.
CREATE TABLE IF NOT EXISTS tenant_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  invitee_email TEXT NOT NULL CHECK (
    length(trim(invitee_email)) BETWEEN 3 AND 254
    AND invitee_email = lower(trim(invitee_email))
  ),
  token_hash TEXT NOT NULL UNIQUE CHECK (
    length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'
  ),
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'MANAGER', 'BILLING', 'MEMBER', 'VIEWER')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  invited_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  accepted_by_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  expired_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (status <> 'ACCEPTED' OR (accepted_by_user_id IS NOT NULL AND accepted_at IS NOT NULL)),
  CHECK (status <> 'REVOKED' OR revoked_at IS NOT NULL),
  CHECK (status <> 'EXPIRED' OR expired_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_invitations_pending_email
  ON tenant_invitations(tenant_id, invitee_email) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_tenant_invitations_status_expiry
  ON tenant_invitations(status, expires_at);

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitations_immutable
BEFORE UPDATE OF tenant_id, invitee_email, token_hash, role, invited_by_user_id, expires_at, created_at
ON tenant_invitations
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_TENANT_INVITATION_FIELDS');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_status_transitions
BEFORE UPDATE OF status ON tenant_invitations
WHEN NOT (
  OLD.status = NEW.status OR
  (OLD.status = 'PENDING' AND NEW.status IN ('ACCEPTED', 'REVOKED', 'EXPIRED'))
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_TENANT_INVITATION_STATUS_TRANSITION');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_expiry_evidence
BEFORE UPDATE OF status ON tenant_invitations
WHEN NEW.status = 'EXPIRED'
  AND (NEW.expired_at IS NULL OR datetime(OLD.expires_at) IS NULL OR datetime('now') < datetime(OLD.expires_at))
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_EXPIRY_EVIDENCE_REQUIRED');
END;

-- Database-level guard: acceptance must occur before expiry, even if a runtime
-- caller forgets the timestamp check. The application still verifies token,
-- recipient identity, membership state and inviter authority.
CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_acceptance_before_expiry
BEFORE UPDATE OF status ON tenant_invitations
WHEN OLD.status = 'PENDING' AND NEW.status = 'ACCEPTED'
  AND (datetime(OLD.expires_at) IS NULL OR datetime('now') >= datetime(OLD.expires_at))
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_EXPIRED');
END;

-- Acceptance/revocation/expiry evidence is immutable after a terminal transition.
-- Pending rows cannot be edited to pre-populate evidence outside their transition.
CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_terminal_evidence_immutable
BEFORE UPDATE OF accepted_by_user_id, accepted_at, revoked_at, expired_at
ON tenant_invitations
WHEN (
  OLD.status <> 'PENDING' AND (
    NEW.accepted_by_user_id IS NOT OLD.accepted_by_user_id OR
    NEW.accepted_at IS NOT OLD.accepted_at OR
    NEW.revoked_at IS NOT OLD.revoked_at OR
    NEW.expired_at IS NOT OLD.expired_at
  )
) OR (
  OLD.status = 'PENDING' AND NEW.status = 'PENDING' AND (
    NEW.accepted_by_user_id IS NOT OLD.accepted_by_user_id OR
    NEW.accepted_at IS NOT OLD.accepted_at OR
    NEW.revoked_at IS NOT OLD.revoked_at OR
    NEW.expired_at IS NOT OLD.expired_at
  )
)
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_EVIDENCE_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_evidence_matches_terminal_status
BEFORE UPDATE OF status, accepted_by_user_id, accepted_at, revoked_at, expired_at
ON tenant_invitations
WHEN (
  NEW.status = 'PENDING' AND (
    NEW.accepted_by_user_id IS NOT NULL OR NEW.accepted_at IS NOT NULL OR
    NEW.revoked_at IS NOT NULL OR NEW.expired_at IS NOT NULL
  )
) OR (
  NEW.status = 'ACCEPTED' AND (
    NEW.accepted_by_user_id IS NULL OR NEW.accepted_at IS NULL OR
    NOT EXISTS (SELECT 1 FROM users u WHERE u.id = NEW.accepted_by_user_id AND lower(trim(u.email)) = NEW.invitee_email) OR
    NEW.revoked_at IS NOT NULL OR NEW.expired_at IS NOT NULL
  )
) OR (
  NEW.status = 'REVOKED' AND (
    NEW.revoked_at IS NULL OR NEW.accepted_by_user_id IS NOT NULL OR
    NEW.accepted_at IS NOT NULL OR NEW.expired_at IS NOT NULL
  )
) OR (
  NEW.status = 'EXPIRED' AND (
    NEW.expired_at IS NULL OR NEW.accepted_by_user_id IS NOT NULL OR
    NEW.accepted_at IS NOT NULL OR NEW.revoked_at IS NOT NULL
  )
)
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_EVIDENCE_STATUS_MISMATCH');
END;

-- Creator identity is an audit/authority anchor; it may not be rewritten.
CREATE TRIGGER IF NOT EXISTS trg_tenant_creator_immutable
BEFORE UPDATE OF created_by_user_id ON tenants
WHEN NEW.created_by_user_id IS NOT OLD.created_by_user_id
BEGIN
  SELECT RAISE(ABORT, 'TENANT_CREATOR_IMMUTABLE');
END;

-- Selected workspace is per-session and is not authorization by itself.
-- Runtime code must re-check session/user/membership/tenant state on EVERY request.
CREATE TABLE IF NOT EXISTS tenant_session_context (
  session_id TEXT PRIMARY KEY NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  selected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tenant_session_context_tenant
  ON tenant_session_context(tenant_id);

CREATE TRIGGER IF NOT EXISTS trg_tenant_session_context_membership_insert
BEFORE INSERT ON tenant_session_context
WHEN NOT EXISTS (
  SELECT 1
  FROM sessions s
  JOIN tenant_memberships m ON m.user_id = s.user_id AND m.tenant_id = NEW.tenant_id
  JOIN tenants t ON t.id = m.tenant_id
  WHERE s.id = NEW.session_id AND m.status = 'ACTIVE' AND t.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'ACTIVE_TENANT_MEMBERSHIP_REQUIRED');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_session_context_membership_update
BEFORE UPDATE OF session_id, tenant_id ON tenant_session_context
WHEN NOT EXISTS (
  SELECT 1
  FROM sessions s
  JOIN tenant_memberships m ON m.user_id = s.user_id AND m.tenant_id = NEW.tenant_id
  JOIN tenants t ON t.id = m.tenant_id
  WHERE s.id = NEW.session_id AND m.status = 'ACTIVE' AND t.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'ACTIVE_TENANT_MEMBERSHIP_REQUIRED');
END;

-- Membership suspension/revocation immediately clears the selected workspace
-- for the affected user's sessions. Request authorization must still re-check
-- membership because this table is context, not a substitute for RBAC.
CREATE TRIGGER IF NOT EXISTS trg_tenant_membership_invalidate_context
AFTER UPDATE OF status ON tenant_memberships
WHEN NEW.status <> 'ACTIVE'
BEGIN
  DELETE FROM tenant_session_context
  WHERE tenant_id = NEW.tenant_id
    AND session_id IN (SELECT id FROM sessions WHERE user_id = NEW.user_id);
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invalidate_context
AFTER UPDATE OF status ON tenants
WHEN NEW.status <> 'ACTIVE'
BEGIN
  DELETE FROM tenant_session_context WHERE tenant_id = NEW.id;
END;
