-- NEXUS SUPRA CYBER SHIELD — governed Preview schema
-- Stores only keyed/pseudonymised IP digests, never raw IP addresses.
-- Apply through the controlled D1 migration process; never auto-create in request handlers.
CREATE TABLE IF NOT EXISTS cyber_ip_blocks (
  ip_hash TEXT PRIMARY KEY,
  reason_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_cyber_ip_blocks_active
  ON cyber_ip_blocks(status, expires_at);
CREATE TABLE IF NOT EXISTS cyber_security_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  ip_hash TEXT,
  route TEXT,
  reason_code TEXT,
  actor_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cyber_security_events_date
  ON cyber_security_events(event_type, created_at);

-- Security events are an immutable audit trail. Corrections must be represented
-- by a new event; historical records are never edited or removed.
CREATE TRIGGER IF NOT EXISTS trg_cyber_security_events_no_update
BEFORE UPDATE ON cyber_security_events
BEGIN
  SELECT RAISE(ABORT, 'CYBER_SECURITY_EVENTS_APPEND_ONLY');
END;
CREATE TRIGGER IF NOT EXISTS trg_cyber_security_events_no_delete
BEFORE DELETE ON cyber_security_events
BEGIN
  SELECT RAISE(ABORT, 'CYBER_SECURITY_EVENTS_APPEND_ONLY');
END;

-- SQLite REPLACE can bypass DELETE triggers when recursive_triggers is off.
-- Reject duplicate event IDs before conflict resolution so the audit row cannot
-- be silently replaced by INSERT OR REPLACE / REPLACE.
CREATE TRIGGER IF NOT EXISTS trg_cyber_security_events_no_replace
BEFORE INSERT ON cyber_security_events
WHEN EXISTS (
  SELECT 1 FROM cyber_security_events WHERE id = NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'CYBER_SECURITY_EVENTS_APPEND_ONLY');
END;
