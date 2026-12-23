-- BELYBUZ HOME SERVICES — transition event correlation.
-- Each state transition receives a unique token so its audit event is inserted
-- only when the guarded state updates in the same D1 batch actually changed rows.
ALTER TABLE home_service_requests ADD COLUMN transition_token TEXT;
ALTER TABLE home_service_quotes ADD COLUMN transition_token TEXT;
ALTER TABLE home_service_assignments ADD COLUMN transition_token TEXT;

-- Prevent duplicate active proposals/acceptances for the same provider and request.
CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_active_assignment_provider
  ON home_service_assignments(organization_id, request_id, provider_user_id)
  WHERE status IN ('PROPOSED','ACCEPTED');

-- Only one provider may hold an accepted assignment for a request at a time.
CREATE UNIQUE INDEX IF NOT EXISTS idx_home_service_one_accepted_assignment_per_request
  ON home_service_assignments(organization_id, request_id)
  WHERE status='ACCEPTED';
