-- Tenant- and user-scoped conversation memory for governed NEXUS SUPRA agents.
-- Apply only through the approved Preview migration workflow; never manually on production.
CREATE TABLE IF NOT EXISTS supra_agent_messages (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  agent_id TEXT NOT NULL CHECK (agent_id IN (
    'NEXUS_SUPRA','ELENA','LABORATOIRE','QUALITE','CONFORMITE','SECURITE',
    'ARCHITECTURE','FINANCE','ANTI_FRAUDE','EXPERIENCE_CLIENT','ACCESSIBILITE',
    'OBSERVABILITE','DEVELOPPEMENT_COMMERCIAL','JURIDIQUE','RISQUES','CONTINUITE'
  )),
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 12000),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_supra_agent_messages_scope
  ON supra_agent_messages (tenant_id, user_id, conversation_id, agent_id, created_at);
