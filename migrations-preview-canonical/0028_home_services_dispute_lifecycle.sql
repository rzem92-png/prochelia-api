-- Home-service dispute lifecycle: one active case per request, retained history.
CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_disputes_one_active_per_request
  ON home_service_disputes(organization_id, request_id)
  WHERE status IN ('OPEN','INVESTIGATING');

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_initial_state
BEFORE INSERT ON home_service_disputes
WHEN NEW.status <> 'OPEN'
 OR NOT EXISTS (
   SELECT 1 FROM home_service_requests r
   JOIN organization_memberships m
     ON m.organization_id=r.organization_id AND m.user_id=NEW.opened_by_user_id
   WHERE r.organization_id=NEW.organization_id AND r.id=NEW.request_id
     AND r.status IN ('ACCEPTED','SCHEDULED','IN_PROGRESS','COMPLETED')
     AND m.status='ACTIVE'
     AND (
       r.client_user_id=NEW.opened_by_user_id
       OR EXISTS (
         SELECT 1 FROM home_service_assignments a
          WHERE a.organization_id=r.organization_id AND a.request_id=r.id
            AND a.provider_user_id=NEW.opened_by_user_id AND a.status='ACCEPTED'
       )
     )
 )
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_DISPUTE_REQUIRES_REQUEST_PARTICIPANT');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_status_transitions
BEFORE UPDATE OF status ON home_service_disputes
WHEN NOT (
  (OLD.status='OPEN' AND NEW.status IN ('INVESTIGATING','RESOLVED','CLOSED')) OR
  (OLD.status='INVESTIGATING' AND NEW.status IN ('RESOLVED','CLOSED')) OR
  (OLD.status='RESOLVED' AND NEW.status='CLOSED')
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_DISPUTE_STATUS_TRANSITION');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_fields_immutable
BEFORE UPDATE OF organization_id,request_id,opened_by_user_id,category,description_object_key ON home_service_disputes
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_DISPUTE_CORE_FIELDS_IMMUTABLE');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_no_delete
BEFORE DELETE ON home_service_disputes
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_DISPUTE_HISTORY_RETAINED');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_dispute_updated_at
AFTER UPDATE OF status ON home_service_disputes
WHEN NEW.status <> OLD.status
BEGIN
  UPDATE home_service_disputes SET updated_at=CURRENT_TIMESTAMP
   WHERE organization_id=NEW.organization_id AND id=NEW.id;
END;
