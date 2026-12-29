-- BELYBUZ account language preference. Existing users remain French by default.
-- Runtime validates values against the same 171-code registry exposed by the UI.
ALTER TABLE users ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'fr'
  CHECK (length(preferred_language) BETWEEN 2 AND 16
    AND preferred_language = lower(preferred_language));
