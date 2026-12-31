-- BELYBUZ — incremental hardening for invitation acceptance on existing Preview databases.
-- 0034 is immutable once applied. This migration replaces its acceptance trigger so
-- an invitation cannot be accepted after the inviter loses authority, the tenant is
-- suspended, or the invitation expires.
DROP TRIGGER IF EXISTS trg_org_invitation_accept_requires_membership;

CREATE TRIGGER trg_org_invitation_accept_requires_membership
BEFORE UPDATE OF status,accepted_user_id,accepted_at ON organization_invitations
WHEN NEW.status='ACCEPTED' AND (
  NOT EXISTS (
    SELECT 1 FROM organization_memberships m
     WHERE m.organization_id=NEW.organization_id
       AND m.user_id=NEW.accepted_user_id
       AND m.role=NEW.intended_role
       AND m.status='active'
  ) OR NOT EXISTS (
    SELECT 1 FROM organizations o
     WHERE o.id=NEW.organization_id AND o.status='active'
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
