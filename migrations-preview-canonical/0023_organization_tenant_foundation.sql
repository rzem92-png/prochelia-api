-- NEXUS integration explicitly consumes this canonical organization/membership schema.
-- Keep role/status literals aligned with src/tenant-context.js and its tenant resolver.
-- BELYBUZ tenant foundation v1.
-- Additive only: creates organization identity and membership boundaries.
-- Existing business rows are intentionally NOT assigned to a tenant here.
-- Business-table scoping/backfill must be a separate reviewed migration before tenant data access is enabled.

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
  legal_name TEXT,
  country_code TEXT NOT NULL DEFAULT 'FR' CHECK (country_code GLOB '[A-Z][A-Z]'),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','ARCHIVED')),
  created_by_user_id TEXT NOT NULL,
  creation_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  UNIQUE (created_by_user_id, creation_key)
);

CREATE TABLE IF NOT EXISTS organization_memberships (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('OWNER','ADMIN','MANAGER','MEMBER','FINANCE','READ_ONLY','CLIENT','INTERVENANT','ENTREPRISE')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_organizations_creator_status
  ON organizations(created_by_user_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_org_memberships_user_status
  ON organization_memberships(user_id, status, organization_id);

CREATE INDEX IF NOT EXISTS idx_org_memberships_org_status_role
  ON organization_memberships(organization_id, status, role, user_id);
