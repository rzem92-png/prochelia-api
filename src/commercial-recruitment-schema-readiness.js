const REQUIRED_COMMERCIAL_RECRUITMENT_TABLES = [
  "commercial_prospects",
  "commercial_playbooks",
  "recruitment_candidates",
  "copilot_growth_actions",
  "sales_results",
];

/** Read-only readiness for migration 0008-managed commercial/recruitment tables. */
export async function commercialRecruitmentSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_COMMERCIAL_RECRUITMENT_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export { REQUIRED_COMMERCIAL_RECRUITMENT_TABLES };
