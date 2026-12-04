-- BELYBUZ 0032 — state-consistent, immutable tenant-invitation evidence
-- Preview candidate only. No remote migration or tenant activation.
-- Terminal acceptance/revocation/expiry evidence must be valid at transition
-- time and cannot be rewritten after the invitation leaves PENDING.

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_pending_evidence_empty
BEFORE UPDATE OF status, accepted_by_user_id, accepted_at, revoked_at, expired_at
ON tenant_invitations
WHEN NEW.status = 'PENDING'
  AND (
    NEW.accepted_by_user_id IS NOT NULL
    OR NEW.accepted_at IS NOT NULL
    OR NEW.revoked_at IS NOT NULL
    OR NEW.expired_at IS NOT NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_EVIDENCE_INVALID');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_terminal_evidence_valid
BEFORE UPDATE OF status, accepted_by_user_id, accepted_at, revoked_at, expired_at
ON tenant_invitations
WHEN OLD.status = 'PENDING'
  AND (
    (
      NEW.status = 'ACCEPTED'
      AND (
        NEW.accepted_by_user_id IS NULL
        OR datetime(OLD.created_at) IS NULL
        OR datetime(NEW.accepted_at) IS NULL
        OR datetime(NEW.accepted_at) < datetime(OLD.created_at)
        OR datetime(NEW.accepted_at) > datetime('now')
        OR NEW.revoked_at IS NOT NULL
        OR NEW.expired_at IS NOT NULL
      )
    )
    OR (
      NEW.status = 'REVOKED'
      AND (
        NEW.revoked_at IS NULL
        OR datetime(OLD.created_at) IS NULL
        OR datetime(NEW.revoked_at) IS NULL
        OR datetime(NEW.revoked_at) < datetime(OLD.created_at)
        OR datetime(NEW.revoked_at) > datetime('now')
        OR NEW.accepted_by_user_id IS NOT NULL
        OR NEW.accepted_at IS NOT NULL
        OR NEW.expired_at IS NOT NULL
      )
    )
    OR (
      NEW.status = 'EXPIRED'
      AND (
        NEW.expired_at IS NULL
        OR datetime(OLD.created_at) IS NULL
        OR datetime(OLD.expires_at) IS NULL
        OR datetime(NEW.expired_at) IS NULL
        OR datetime(NEW.expired_at) < datetime(OLD.expires_at)
        OR datetime(NEW.expired_at) > datetime('now')
        OR NEW.accepted_by_user_id IS NOT NULL
        OR NEW.accepted_at IS NOT NULL
        OR NEW.revoked_at IS NOT NULL
      )
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_EVIDENCE_INVALID');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_evidence_immutability_0032
BEFORE UPDATE OF status, accepted_by_user_id, accepted_at, revoked_at, expired_at
ON tenant_invitations
WHEN OLD.status <> 'PENDING'
  AND (
    NEW.status IS NOT OLD.status
    OR NEW.accepted_by_user_id IS NOT OLD.accepted_by_user_id
    OR NEW.accepted_at IS NOT OLD.accepted_at
    OR NEW.revoked_at IS NOT OLD.revoked_at
    OR NEW.expired_at IS NOT OLD.expired_at
  )
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_TERMINAL_EVIDENCE_IMMUTABLE');
END;

-- Tenant creator identity is an authority/audit anchor and cannot be rewritten.
CREATE TRIGGER IF NOT EXISTS trg_tenant_creator_identity_immutable_0032
BEFORE UPDATE OF created_by_user_id ON tenants
WHEN NEW.created_by_user_id IS NOT OLD.created_by_user_id
BEGIN
  SELECT RAISE(ABORT, 'TENANT_CREATOR_IMMUTABLE');
END;
