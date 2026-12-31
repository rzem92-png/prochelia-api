-- BELYBUZ — tenant-scoped, invitation-only onboarding for CLIENT and PROVIDER accounts.
-- The 256-bit bearer token is stored only as a SHA-256 digest. The raw token is returned
-- once to the authenticated OWNER/MANAGER for sharing through a private channel.
-- This migration does not enable invitations or alter existing memberships.
ALTER TABLE users ADD COLUMN adult_confirmed_at TEXT;

CREATE TABLE IF NOT EXISTS organization_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  email_normalized TEXT NOT NULL CHECK (
    length(email_normalized) BETWEEN 6 AND 254
    AND email_normalized = lower(trim(email_normalized))
    AND instr(email_normalized, '@') > 1
  ),
  intended_role TEXT NOT NULL CHECK (intended_role IN ('CLIENT','PROVIDER')),
  token_sha256 TEXT NOT NULL UNIQUE CHECK (length(token_sha256) = 43),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REVOKED','EXPIRED','DELIVERY_FAILED')),
  idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 128),
  invited_by_user_id TEXT NOT NULL,
  accepted_user_id TEXT,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (organization_id, idempotency_key),
  UNIQUE (id, organization_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (accepted_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CHECK (
    (status = 'PENDING' AND accepted_at IS NULL AND revoked_at IS NULL AND accepted_user_id IS NULL) OR
    (status = 'ACCEPTED' AND accepted_at IS NOT NULL AND revoked_at IS NULL AND accepted_user_id IS NOT NULL) OR
    (status IN ('REVOKED','EXPIRED','DELIVERY_FAILED') AND accepted_at IS NULL AND revoked_at IS NOT NULL AND accepted_user_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_org_invitations_one_pending_email
  ON organization_invitations(organization_id,email_normalized)
  WHERE status='PENDING';
CREATE INDEX IF NOT EXISTS idx_org_invitations_status_expiry
  ON organization_invitations(organization_id,status,expires_at);
CREATE INDEX IF NOT EXISTS idx_org_invitations_inviter_created
  ON organization_invitations(organization_id,invited_by_user_id,created_at);

CREATE TABLE IF NOT EXISTS organization_invitation_events (
  id TEXT PRIMARY KEY NOT NULL,
  invitation_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  actor_user_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('CREATED','ACCEPTED','REVOKED','EXPIRED','DELIVERY_FAILED')),
  reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) BETWEEN 2 AND 80),
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (invitation_id,organization_id)
    REFERENCES organization_invitations(id,organization_id) ON DELETE RESTRICT,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_org_invitation_events_timeline
  ON organization_invitation_events(organization_id,occurred_at,id);

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_authorized_inviter
BEFORE INSERT ON organization_invitations
WHEN NOT EXISTS (
  SELECT 1
    FROM organizations o
    JOIN organization_memberships m ON m.organization_id=o.id
   WHERE o.id=NEW.organization_id
     AND o.status='active'
     AND m.user_id=NEW.invited_by_user_id
     AND m.status='active'
     AND m.role IN ('OWNER','MANAGER')
)
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_REQUIRES_ACTIVE_OWNER_OR_MANAGER');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_initial_pending
BEFORE INSERT ON organization_invitations
WHEN NEW.status<>'PENDING' OR NEW.accepted_at IS NOT NULL OR NEW.revoked_at IS NOT NULL OR NEW.accepted_user_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_MUST_START_PENDING');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_identity_immutable
BEFORE UPDATE OF id,organization_id,email_normalized,intended_role,token_sha256,idempotency_key,invited_by_user_id,expires_at
ON organization_invitations
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_IDENTITY_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_terminal
BEFORE UPDATE ON organization_invitations
WHEN OLD.status<>'PENDING'
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_TERMINAL');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_accept_requires_membership
BEFORE UPDATE OF status,accepted_user_id,accepted_at ON organization_invitations
WHEN NEW.status='ACCEPTED' AND (
  NOT EXISTS (
    SELECT 1 FROM organization_memberships m
     WHERE m.organization_id=NEW.organization_id
       AND m.user_id=NEW.accepted_user_id
       AND m.role=NEW.intended_role
       AND m.status='active'
  ) OR NOT EXISTS (
    SELECT 1 FROM organizations o WHERE o.id=NEW.organization_id AND o.status='active'
  ) OR NOT EXISTS (
    SELECT 1 FROM organization_memberships inviter
     WHERE inviter.organization_id=NEW.organization_id
       AND inviter.user_id=NEW.invited_by_user_id
       AND inviter.status='active'
       AND inviter.role IN ('OWNER','MANAGER')
  ) OR julianday(NEW.expires_at)<=julianday('now')
)
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_ACCEPTANCE_REQUIRES_ACTIVE_MEMBERSHIP');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_email_matches_user
BEFORE UPDATE OF accepted_user_id ON organization_invitations
WHEN NEW.accepted_user_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM users u
   WHERE u.id=NEW.accepted_user_id
     AND lower(trim(u.email))=NEW.email_normalized
     AND u.status='active'
)
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_ACCEPTED_USER_EMAIL_MISMATCH');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_event_actor_scope
BEFORE INSERT ON organization_invitation_events
WHEN NEW.actor_user_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM organization_memberships m
   WHERE m.organization_id=NEW.organization_id
     AND m.user_id=NEW.actor_user_id
     AND m.status='active'
)
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_EVENT_ACTOR_OUTSIDE_ORGANIZATION');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_events_no_update
BEFORE UPDATE ON organization_invitation_events
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_EVENTS_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_events_no_delete
BEFORE DELETE ON organization_invitation_events
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_EVENTS_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_org_invitation_no_delete
BEFORE DELETE ON organization_invitations
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATIONS_ARE_AUDIT_RECORDS');
END;


CREATE TRIGGER IF NOT EXISTS trg_org_invitation_accept_requires_confirmed_linked_profile
BEFORE UPDATE OF status,accepted_user_id,accepted_at ON organization_invitations
WHEN NEW.status='ACCEPTED' AND NOT EXISTS (
  SELECT 1
    FROM users u
   WHERE u.id=NEW.accepted_user_id
     AND u.role=CASE WHEN NEW.intended_role='CLIENT' THEN 'client' ELSE 'intervenant' END
     AND u.status='active'
     AND u.adult_confirmed_at IS NOT NULL
     AND (
       (NEW.intended_role='CLIENT' AND EXISTS (
         SELECT 1
           FROM clients c
           JOIN organization_resource_links l
             ON l.resource_type='client' AND l.resource_id=c.id
          WHERE c.user_id=u.id
            AND l.organization_id=NEW.organization_id
            AND l.status='active'
       ))
       OR
       (NEW.intended_role='PROVIDER' AND EXISTS (
         SELECT 1
           FROM intervenants p
           JOIN organization_resource_links l
             ON l.resource_type='intervenant' AND l.resource_id=p.id
          WHERE p.user_id=u.id
            AND l.organization_id=NEW.organization_id
            AND l.status='active'
       ))
     )
)
BEGIN
  SELECT RAISE(ABORT,'ORG_INVITATION_ACCEPTANCE_REQUIRES_CONFIRMED_LINKED_PROFILE');
END;
