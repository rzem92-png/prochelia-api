-- Keep request and visit lifecycle states coherent at the database boundary.
-- A scheduled visit can only be created from an ACCEPTED request.
DROP TRIGGER IF EXISTS trg_home_service_visit_initial_state;
CREATE TRIGGER trg_home_service_visit_initial_state
BEFORE INSERT ON home_service_visits
WHEN NEW.status <> 'SCHEDULED'
 OR NOT EXISTS (
   SELECT 1 FROM home_service_assignments a
   JOIN home_service_availability_slots s
     ON s.organization_id=a.organization_id AND s.id=a.availability_slot_id
   JOIN home_service_requests r
     ON r.organization_id=a.organization_id AND r.id=a.request_id
   WHERE a.organization_id=NEW.organization_id AND a.id=NEW.assignment_id
     AND a.request_id=NEW.request_id AND a.status='ACCEPTED'
     AND s.status='BOOKED'
     AND r.status='ACCEPTED'
     AND julianday(NEW.scheduled_start_at)=julianday(s.starts_at)
     AND julianday(NEW.scheduled_end_at)=julianday(s.ends_at)
 )
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_VISIT_REQUIRES_ACCEPTED_REQUEST_AND_BOOKED_SLOT');
END;

DROP TRIGGER IF EXISTS trg_home_service_request_status_transitions;
CREATE TRIGGER trg_home_service_request_status_transitions
BEFORE UPDATE OF status ON home_service_requests
WHEN NOT (
  (OLD.status='SUBMITTED' AND NEW.status IN ('QUALIFYING','CANCELLED')) OR
  (OLD.status='QUALIFYING' AND NEW.status IN ('QUOTED','CANCELLED')) OR
  (OLD.status='QUOTED' AND NEW.status IN ('ACCEPTED','CANCELLED')) OR
  (OLD.status='ACCEPTED' AND NEW.status IN ('SCHEDULED','CANCELLED','DISPUTED')) OR
  (OLD.status='SCHEDULED' AND NEW.status IN ('IN_PROGRESS','CANCELLED','DISPUTED')) OR
  (OLD.status='IN_PROGRESS' AND NEW.status IN ('COMPLETED','CANCELLED','DISPUTED')) OR
  (OLD.status='COMPLETED' AND NEW.status='DISPUTED')
)
BEGIN
  SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_REQUEST_STATUS_TRANSITION');
END;

-- The visit is the source of truth for operational progression.
CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_request_schedule
AFTER INSERT ON home_service_visits
BEGIN
  UPDATE home_service_requests SET status='SCHEDULED'
   WHERE organization_id=NEW.organization_id AND id=NEW.request_id AND status='ACCEPTED';
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_request_status_sync
AFTER UPDATE OF status ON home_service_visits
WHEN NEW.status <> OLD.status
BEGIN
  UPDATE home_service_requests
     SET status=CASE
       WHEN NEW.status='IN_PROGRESS' THEN 'IN_PROGRESS'
       WHEN NEW.status='COMPLETED' THEN 'COMPLETED'
       WHEN NEW.status IN ('CANCELLED','NO_SHOW') THEN 'CANCELLED'
       ELSE status END
   WHERE organization_id=NEW.organization_id AND id=NEW.request_id
     AND (
       (NEW.status='IN_PROGRESS' AND status='SCHEDULED') OR
       (NEW.status='COMPLETED' AND status='IN_PROGRESS') OR
       (NEW.status IN ('CANCELLED','NO_SHOW') AND status IN ('ACCEPTED','SCHEDULED','IN_PROGRESS'))
     );
END;
