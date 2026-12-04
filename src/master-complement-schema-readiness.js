const REQUIRED_MASTER_COMPLEMENT_TABLES = [
  "brand_identity",
  "brand_assets",
  "brand_clearance_log",
  "interface_profiles",
  "support_cases",
  "support_case_events",
  "copilot_resolution_rules",
];

/** Read-only readiness for canonical migration 0013 master-complement tables. */
export async function masterComplementSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_MASTER_COMPLEMENT_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}
export { REQUIRED_MASTER_COMPLEMENT_TABLES };
