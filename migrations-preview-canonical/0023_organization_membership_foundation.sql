-- BELYBUZ — explicit organization and membership foundation.
-- Additive only: deliberately does not guess or backfill ownership of legacy rows.
-- Existing directory/finance reads must remain fail-closed until verified links exist.

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  legal_name TEXT,
  display_name TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'FR' CHECK (length(country_code) = 2),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_organizations_status
  ON organizations(status, created_at);

CREATE TABLE IF NOT EXISTS organization_memberships (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('OWNER','MANAGER','FINANCE','SUPPORT','CLIENT','PROVIDER')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited','active','suspended','revoked')),
  invited_by_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  activated_at TEXT,
  revoked_at TEXT,
  UNIQUE (organization_id, user_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_org_memberships_user_status
  ON organization_memberships(user_id, status, organization_id);

CREATE INDEX IF NOT EXISTS idx_org_memberships_org_status_role
  ON organization_memberships(organization_id, status, role, user_id);

CREATE TABLE IF NOT EXISTS organization_resource_links (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('business_profile','client','intervenant','mission')),
  resource_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','revoked')),
  linked_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT,
  UNIQUE (organization_id, resource_type, resource_id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (linked_by_user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_org_resource_links_resource
  ON organization_resource_links(resource_type, resource_id, status, organization_id);

CREATE INDEX IF NOT EXISTS idx_org_resource_links_org
  ON organization_resource_links(organization_id, resource_type, status, resource_id);
