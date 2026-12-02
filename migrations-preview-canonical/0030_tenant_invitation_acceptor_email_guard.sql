-- BELYBUZ 0030 — bind invitation acceptance to the invited account email
-- Preview candidate only. No remote migration or tenant activation.
-- Token possession and expiry remain application responsibilities; this guard
-- prevents a different account from accepting an invitation by direct D1 write.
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
