const REQUIRED_OPERATIONAL_TABLES = [
  "action_outbox",
  "copilot_briefings",
  "loyalty_events",
  "loyalty_balances",
  "quality_events",
  "b2b_leads",
  "capacity_snapshots",
  "finance_forecasts",
  "system_checks",
];
const REQUIRED_ACTION_OUTBOX_COLUMNS = ["case_id", "processed_at"];

/** Read-only readiness for migration 0014-managed operational tables. */
export async function operationalSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_OPERATIONAL_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  try {
    const info = await db.prepare("PRAGMA table_info(action_outbox)").all();
    if (info?.success !== true || !Array.isArray(info.results)) return false;
    const columns = new Set(info.results.map(row => String(row.name)));
    if (!REQUIRED_ACTION_OUTBOX_COLUMNS.every(column => columns.has(column))) return false;
  } catch {
    return false;
  }
  return true;
}

export { REQUIRED_OPERATIONAL_TABLES, REQUIRED_ACTION_OUTBOX_COLUMNS };
