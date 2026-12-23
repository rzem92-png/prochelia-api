-- BELYBUZ HOME SERVICES — transition event correlation.
-- Each state transition receives a unique token so its audit event is inserted
-- only when the guarded state updates in the same D1 batch actually changed rows.
ALTER TABLE home_service_requests ADD COLUMN transition_token TEXT;
ALTER TABLE home_service_quotes ADD COLUMN transition_token TEXT;
