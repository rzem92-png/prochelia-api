const REQUIRED_CONSOLIDATED_TABLES = [
  "platform_settings",
  "business_profiles",
  "métier_catalog",
  "metier_suggestions",
  "pricing_policies",
  "pricing_travel_policies",
  "pricing_route_estimates",
  "pricing_route_estimate_audit",
  "pricing_holidays",
  "pricing_quotes",
  "operational_cases",
  "case_actions",
  "copilot_log",
  "activity_journal",
  "commercial_tasks",
  "recruitment_tasks",
  "complaints",
  "accounting_ledger",
  "business_expenses",
  "notification_outbox",
  "compliance_events",
];
const REQUIRED_PLATFORM_SETTINGS = [
  "project_phase",
  "fuel_cost_per_km_cents",
  "default_margin_percent",
  "software_monthly_cost_cents",
  "automation_policy",
  "b2b_model",
  "b2c_model",
];

/** Read-only readiness for canonical migration 0018 tables and its defaults. */
export async function consolidatedSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_CONSOLIDATED_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  for (const key of REQUIRED_PLATFORM_SETTINGS) {
    try {
      const row = await db.prepare("SELECT key FROM platform_settings WHERE key=? LIMIT 1").bind(key).first();
      if (!row || row.key !== key) return false;
    } catch {
      return false;
    }
  }
  return true;
}
export { REQUIRED_CONSOLIDATED_TABLES, REQUIRED_PLATFORM_SETTINGS };
