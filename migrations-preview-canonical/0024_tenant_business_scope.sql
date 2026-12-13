-- BELYBUZ tenant business scope v1.
-- Additive-only migration. Existing business rows remain tenant_id NULL.
-- No automatic backfill: historical ownership must be proven per row before assignment.
-- Apply only after a restorable isolated D1 snapshot and explicit schema review.

ALTER TABLE clients ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_clients_tenant_id ON clients(tenant_id);
ALTER TABLE intervenants ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_intervenants_tenant_id ON intervenants(tenant_id);
ALTER TABLE missions ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_missions_tenant_id ON missions(tenant_id);
ALTER TABLE tarifs ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_tarifs_tenant_id ON tarifs(tenant_id);
ALTER TABLE paiements ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_paiements_tenant_id ON paiements(tenant_id);
ALTER TABLE disponibilites ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_disponibilites_tenant_id ON disponibilites(tenant_id);
ALTER TABLE evaluations ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_evaluations_tenant_id ON evaluations(tenant_id);
ALTER TABLE documents ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_documents_tenant_id ON documents(tenant_id);
ALTER TABLE conflits ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_conflits_tenant_id ON conflits(tenant_id);
ALTER TABLE journal ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_journal_tenant_id ON journal(tenant_id);
ALTER TABLE copilot_interactions ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_copilot_interactions_tenant_id ON copilot_interactions(tenant_id);
ALTER TABLE copilot_action_plans ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_copilot_action_plans_tenant_id ON copilot_action_plans(tenant_id);
ALTER TABLE trust_verifications ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_trust_verifications_tenant_id ON trust_verifications(tenant_id);
ALTER TABLE commercial_prospects ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_commercial_prospects_tenant_id ON commercial_prospects(tenant_id);
ALTER TABLE recruitment_candidates ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_recruitment_candidates_tenant_id ON recruitment_candidates(tenant_id);
ALTER TABLE copilot_growth_actions ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_copilot_growth_actions_tenant_id ON copilot_growth_actions(tenant_id);
ALTER TABLE sales_results ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_sales_results_tenant_id ON sales_results(tenant_id);
ALTER TABLE finance_workspace_entries ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_finance_workspace_entries_tenant_id ON finance_workspace_entries(tenant_id);
ALTER TABLE finance_export_log ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_finance_export_log_tenant_id ON finance_export_log(tenant_id);
ALTER TABLE finance_resolution_cases ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_finance_resolution_cases_tenant_id ON finance_resolution_cases(tenant_id);
ALTER TABLE promotions ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_promotions_tenant_id ON promotions(tenant_id);
ALTER TABLE promotion_recommendations ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_promotion_recommendations_tenant_id ON promotion_recommendations(tenant_id);
ALTER TABLE commercial_events ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_commercial_events_tenant_id ON commercial_events(tenant_id);
ALTER TABLE client_value_scores ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_client_value_scores_tenant_id ON client_value_scores(tenant_id);
ALTER TABLE strategic_alerts ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_strategic_alerts_tenant_id ON strategic_alerts(tenant_id);
ALTER TABLE support_cases ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_support_cases_tenant_id ON support_cases(tenant_id);
ALTER TABLE support_case_events ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_support_case_events_tenant_id ON support_case_events(tenant_id);
ALTER TABLE action_outbox ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_action_outbox_tenant_id ON action_outbox(tenant_id);
ALTER TABLE loyalty_events ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_loyalty_events_tenant_id ON loyalty_events(tenant_id);
ALTER TABLE loyalty_balances ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_loyalty_balances_tenant_id ON loyalty_balances(tenant_id);
ALTER TABLE quality_events ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_quality_events_tenant_id ON quality_events(tenant_id);
ALTER TABLE b2b_leads ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_b2b_leads_tenant_id ON b2b_leads(tenant_id);
ALTER TABLE operational_cases ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_operational_cases_tenant_id ON operational_cases(tenant_id);
ALTER TABLE case_actions ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_case_actions_tenant_id ON case_actions(tenant_id);
ALTER TABLE copilot_log ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_copilot_log_tenant_id ON copilot_log(tenant_id);
ALTER TABLE commercial_tasks ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_commercial_tasks_tenant_id ON commercial_tasks(tenant_id);
ALTER TABLE recruitment_tasks ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_recruitment_tasks_tenant_id ON recruitment_tasks(tenant_id);
ALTER TABLE complaints ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_complaints_tenant_id ON complaints(tenant_id);
ALTER TABLE accounting_ledger ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_accounting_ledger_tenant_id ON accounting_ledger(tenant_id);
ALTER TABLE business_expenses ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_business_expenses_tenant_id ON business_expenses(tenant_id);
ALTER TABLE notification_outbox ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_notification_outbox_tenant_id ON notification_outbox(tenant_id);
ALTER TABLE compliance_events ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_compliance_events_tenant_id ON compliance_events(tenant_id);
ALTER TABLE identity_verifications ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_identity_verifications_tenant_id ON identity_verifications(tenant_id);
ALTER TABLE mission_security ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_mission_security_tenant_id ON mission_security(tenant_id);
ALTER TABLE mission_security_attempts ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_mission_security_attempts_tenant_id ON mission_security_attempts(tenant_id);
ALTER TABLE security_audit ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_security_audit_tenant_id ON security_audit(tenant_id);
ALTER TABLE document_security_scans ADD COLUMN tenant_id TEXT REFERENCES organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_document_security_scans_tenant_id ON document_security_scans(tenant_id);

CREATE TABLE IF NOT EXISTS tenant_backfill_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  source_table TEXT NOT NULL CHECK (source_table IN ('clients','intervenants','missions','tarifs','paiements','disponibilites','evaluations','documents','conflits','journal','copilot_interactions','copilot_action_plans','trust_verifications','commercial_prospects','recruitment_candidates','copilot_growth_actions','sales_results','finance_workspace_entries','finance_export_log','finance_resolution_cases','promotions','promotion_recommendations','commercial_events','client_value_scores','strategic_alerts','support_cases','support_case_events','action_outbox','loyalty_events','loyalty_balances','quality_events','b2b_leads','operational_cases','case_actions','copilot_log','commercial_tasks','recruitment_tasks','complaints','accounting_ledger','business_expenses','notification_outbox','compliance_events','identity_verifications','mission_security','mission_security_attempts','security_audit','document_security_scans')),
  source_row_id TEXT NOT NULL,
  candidate_organization_id TEXT,
  decision_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (decision_status IN ('PENDING','APPROVED','REJECTED','NEEDS_EVIDENCE')),
  evidence_ref TEXT,
  reviewed_by_user_id TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (candidate_organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  UNIQUE (source_table, source_row_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_backfill_reviews_status
  ON tenant_backfill_reviews(decision_status, source_table, created_at);
CREATE INDEX IF NOT EXISTS idx_tenant_backfill_reviews_org
  ON tenant_backfill_reviews(candidate_organization_id, decision_status);

-- Release gate: tenant-scoped business reads/writes remain disabled until
-- all relevant rows are assigned from reviewed evidence and every route
-- enforces membership + tenant_id in SQL. NULL is deliberately not global.


-- Durable idempotency for organization creation across both legacy and current
-- organization table layouts. This table is the source of truth for retries.
CREATE TABLE IF NOT EXISTS organization_creation_requests (
  id TEXT PRIMARY KEY NOT NULL,
  created_by_user_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  UNIQUE (created_by_user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_organization_creation_requests_org
  ON organization_creation_requests(organization_id, created_at);
