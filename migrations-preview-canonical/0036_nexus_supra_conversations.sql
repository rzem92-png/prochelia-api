-- Tenant-scoped NEXUS SUPRA conversation memory and audit enforcement.
-- Additive; applied only by the explicitly confirmed Preview migration workflow.
CREATE TABLE IF NOT EXISTS supra_agent_messages (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  conversation_id TEXT NOT NULL,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('NEXUS_SUPRA','ELENA','LABORATOIRE','QUALITE','CONFORMITE','SECURITE','ARCHITECTURE','FINANCE','ANTI_FRAUDE','EXPERIENCE_CLIENT','ACCESSIBILITE','OBSERVABILITE','DEVELOPPEMENT_COMMERCIAL','JURIDIQUE','RISQUES','CONTINUITE')),
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 12000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_supra_agent_messages_scope ON supra_agent_messages(tenant_id,user_id,conversation_id,agent_id,created_at);
CREATE TRIGGER IF NOT EXISTS trg_supra_audit_events_require_active_org BEFORE INSERT ON supra_audit_events
WHEN NEW.tenant_id IS NULL OR NOT EXISTS (SELECT 1 FROM organizations o WHERE o.id=NEW.tenant_id AND o.status='active')
BEGIN SELECT RAISE(ABORT,'SUPRA_AUDIT_ACTIVE_ORGANIZATION_REQUIRED'); END;
CREATE INDEX IF NOT EXISTS idx_supra_audit_events_tenant_created_at ON supra_audit_events(tenant_id,created_at);
