-- Canonical reconciliation for the organization foundation and resource links.
-- Preview already contains the resource-link table and two valid rows; Lab is
-- missing that table and idx_organizations_status. IF NOT EXISTS preserves Preview
-- data while bringing both environments to the same reviewed schema.
-- Do not backfill or rewrite business records in this migration.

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

CREATE INDEX IF NOT EXISTS idx_org_resource_links_org
  ON organization_resource_links(organization_id, resource_type, status, resource_id);

CREATE INDEX IF NOT EXISTS idx_org_resource_links_resource
  ON organization_resource_links(resource_type, resource_id, status, organization_id);

CREATE INDEX IF NOT EXISTS idx_organizations_status
  ON organizations(status, created_at);
