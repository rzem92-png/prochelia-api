const REQUIRED_STRATEGIC_TABLES = [
  "promotions",
  "promotion_recommendations",
  "commercial_events",
  "market_signals",
  "client_value_scores",
  "strategic_alerts",
];

/** Read-only readiness for migration 0010-managed strategic tables. */
export async function strategicSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_STRATEGIC_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export { REQUIRED_STRATEGIC_TABLES };
