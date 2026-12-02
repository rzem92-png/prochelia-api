-- BELYBUZ 0034 — close append-only gaps in Nexus Supra audit/approval evidence.
-- Preview candidate only. No business execution or remote database write.
-- Migration 0022 already protects approval votes/events and immutable request fields.
-- This increment additionally protects the root audit stream and request deletion.

CREATE TRIGGER IF NOT EXISTS trg_supra_audit_events_no_update
BEFORE UPDATE ON supra_audit_events
BEGIN
  SELECT RAISE(ABORT, 'SUPRA_AUDIT_EVENTS_ARE_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_supra_audit_events_no_delete
BEFORE DELETE ON supra_audit_events
BEGIN
  SELECT RAISE(ABORT, 'SUPRA_AUDIT_EVENTS_ARE_APPEND_ONLY');
END;

CREATE TRIGGER IF NOT EXISTS trg_supra_approval_requests_no_delete
BEFORE DELETE ON supra_approval_requests
BEGIN
  SELECT RAISE(ABORT, 'APPROVAL_REQUESTS_ARE_APPEND_ONLY');
END;
