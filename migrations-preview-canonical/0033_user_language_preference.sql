-- Restore the canonical user language preference migration.
-- The deployed Preview schema confirms this exact column definition.
ALTER TABLE users ADD COLUMN preferred_language TEXT NOT NULL DEFAULT 'fr';
