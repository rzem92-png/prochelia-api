-- Per-account language preference. French is the platform default.
-- The API allowlist controls supported tags; this shape check deliberately permits future additions.
ALTER TABLE users
  ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'fr'
  CHECK (
    length(preferred_language) BETWEEN 2 AND 35
    AND preferred_language NOT GLOB '*[^a-z0-9-]*'
    AND preferred_language NOT GLOB '-*'
    AND preferred_language NOT GLOB '*-'
  );
