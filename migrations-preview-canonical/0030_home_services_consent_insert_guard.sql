-- BELYBUZ HOME SERVICES — enforce client ownership for consent supplied at intent creation.
-- Migration 0028 already guarded consent updates; this closes the INSERT-time gap and
-- records an explicit consent event when consent is captured in the initial insert.

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_consent_client_owner_insert
BEFORE INSERT ON home_service_evidence_intents
WHEN NEW.consent_recorded_at IS NOT NULL
 AND NOT EXISTS (
   SELECT 1
     FROM home_service_requests r
     JOIN organization_memberships m
       ON m.organization_id=r.organization_id AND m.user_id=NEW.consent_recorded_by_user_id
    WHERE r.organization_id=NEW.organization_id
      AND r.id=NEW.request_id
      AND r.client_user_id=NEW.consent_recorded_by_user_id
      AND m.role='CLIENT' AND m.status='active'
 )
BEGIN SELECT RAISE(ABORT,'HOME_SERVICE_EVIDENCE_CLIENT_CONSENT_REQUIRED'); END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_evidence_consent_audit_insert
AFTER INSERT ON home_service_evidence_intents
WHEN NEW.consent_recorded_at IS NOT NULL
BEGIN
  INSERT INTO home_service_evidence_audit_events
    (id,organization_id,intent_id,actor_type,actor_user_id,event_type,metadata_json)
  VALUES (
    lower(hex(randomblob(16))),NEW.organization_id,NEW.id,'HUMAN',NEW.consent_recorded_by_user_id,
    'CONSENT_RECORDED',json_object('consent_recorded_at',NEW.consent_recorded_at,'captured_on_intent_creation',1)
  );
END;
