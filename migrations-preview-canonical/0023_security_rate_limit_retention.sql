-- Forward-only retention for pseudonymous rate-limit subject hashes.
-- Keep at most 24 hours of request-window history; never store raw IP addresses.
-- The one-row minute marker bounds cleanup to the first newly inserted bucket each minute.
CREATE TABLE IF NOT EXISTS security_rate_limit_maintenance (
  id TEXT PRIMARY KEY CHECK (id = 'prune'),
  minute_key TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS trg_security_rate_limits_prune_expired
AFTER INSERT ON security_rate_limits
WHEN NOT EXISTS (
  SELECT 1
    FROM security_rate_limit_maintenance
   WHERE id = 'prune'
     AND minute_key = strftime('%Y-%m-%dT%H:%M:00Z', 'now')
)
BEGIN
  INSERT INTO security_rate_limit_maintenance (id, minute_key)
  VALUES ('prune', strftime('%Y-%m-%dT%H:%M:00Z', 'now'))
  ON CONFLICT(id) DO UPDATE SET minute_key = excluded.minute_key;

  DELETE FROM security_rate_limits
   WHERE window_start < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day');
END;
