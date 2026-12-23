-- BELYBUZ HOME SERVICES — transition event correlation.
-- Each state transition receives a unique token so its audit event is inserted
-- only when the guarded state update in the same D1 batch actually changed a row.
ALTER TABLE home_service_requests ADD COLUMN transition_token TEXT;
