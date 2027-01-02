-- One-time email verification codes for the initial Gérante account and password recovery.
CREATE TABLE IF NOT EXISTS gerante_email_codes (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('bootstrap','password_reset')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  verified_at TEXT,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_gerante_email_codes_lookup
  ON gerante_email_codes(email,purpose,created_at);
