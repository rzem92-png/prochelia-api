-- Home-service visits: one operational visit per accepted assignment.
-- All transitions are constrained in D1 as a second line of defence.
CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_visit_one_per_assignment
  ON home_service_visits(organization_id, assignment_id);

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_initial_state
BEFORE INSERT ON home_service_visits
WHEN NEW.status <> 'SCHEDULED'
 OR NOT EXISTS (
   SELECT 1 FROM home_service_assignments a
   JOIN home_service_availability_slots s
     ON s.organization_id=a.organization_id AND s.id=a.availability_slot_id
   WHERE a.organization_id=NEW.organization_id AND a.id=NEW.assignment_id
     AND a.request_id=NEW.request_id AND a.status='ACCEPTED'
     AND s.status='BOOKED'
     AND julianday(NEW.scheduled_start_at)=julianday(s.starts_at)
     AND julianday(NEW.scheduled_end_at)=julianday(s.ends_at)
 )
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_VISIT_REQUIRES_ACCEPTED_BOOKED_SLOT');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_status_transitions
BEFORE UPDATE OF status ON home_service_visits
WHEN NOT (
  (OLD.status='SCHEDULED' AND NEW.status IN ('PROVIDER_ON_SITE','CANCELLED','NO_SHOW')) OR
  (OLD.status='PROVIDER_ON_SITE' AND NEW.status IN ('IN_PROGRESS','CANCELLED','NO_SHOW')) OR
  (OLD.status='IN_PROGRESS' AND NEW.status IN ('COMPLETED','CANCELLED'))
)
 OR (NEW.status IN ('PROVIDER_ON_SITE','IN_PROGRESS') AND NEW.started_at IS NULL)
 OR (NEW.status='COMPLETED' AND (NEW.started_at IS NULL OR NEW.completed_at IS NULL))
BEGIN
  SELECT RAISE(ABORT, 'INVALID_HOME_SERVICE_VISIT_STATUS_TRANSITION');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_no_delete
BEFORE DELETE ON home_service_visits
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_VISIT_HISTORY_RETAINED');
END;

CREATE TRIGGER IF NOT EXISTS trg_home_service_visit_schedule_immutable
BEFORE UPDATE OF organization_id,request_id,assignment_id,scheduled_start_at,scheduled_end_at ON home_service_visits
BEGIN
  SELECT RAISE(ABORT, 'HOME_SERVICE_VISIT_SCHEDULE_IMMUTABLE');
END;
