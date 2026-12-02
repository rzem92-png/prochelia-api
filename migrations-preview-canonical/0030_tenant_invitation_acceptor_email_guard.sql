-- BELYBUZ 0030 — bind invitation acceptance to the invited account email
-- Preview candidate only. No remote migration or tenant activation.
-- Token possession and expiry remain application responsibilities; this guard
-- prevents a different account from accepting an invitation by direct D1 write.
CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_initial_state
BEFORE INSERT ON tenant_invitations
WHEN NEW.status <> 'PENDING'
  OR NEW.accepted_by_user_id IS NOT NULL
  OR NEW.accepted_at IS NOT NULL
  OR NEW.revoked_at IS NOT NULL
  OR NEW.expired_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_INITIAL_STATE_INVALID');
END;

CREATE TRIGGER IF NOT EXISTS trg_tenant_invitation_acceptance_identity
BEFORE UPDATE OF status, accepted_by_user_id ON tenant_invitations
WHEN NEW.status = 'ACCEPTED'
  AND NOT EXISTS (
    SELECT 1 FROM users u
    WHERE u.id = NEW.accepted_by_user_id
      AND lower(trim(u.email)) = NEW.invitee_email
  )
BEGIN
  SELECT RAISE(ABORT, 'TENANT_INVITATION_ACCEPTOR_EMAIL_MISMATCH');
END;
