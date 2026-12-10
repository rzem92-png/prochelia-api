const REQUIRED = new Set([
  "table:action_outbox",
  "table:copilot_briefings",
  "table:loyalty_events",
  "table:loyalty_balances",
  "table:quality_events",
  "table:b2b_leads",
  "table:capacity_snapshots",
  "table:finance_forecasts",
  "table:system_checks",
  "index:idx_action_outbox_status",
  "index:idx_copilot_briefings_open",
  "index:idx_capacity_date"
]);

export async function operationalSchemaReady(db) {
  if (!db) return false;
  try {
    const result = await db.prepare(
      "SELECT type, name FROM sqlite_master WHERE (type='table' AND name IN ('action_outbox','copilot_briefings','loyalty_events','loyalty_balances','quality_events','b2b_leads','capacity_snapshots','finance_forecasts','system_checks')) OR (type='index' AND name IN ('idx_action_outbox_status','idx_copilot_briefings_open','idx_capacity_date'))"
    ).all();
    const missing = new Set(REQUIRED);
    for (const row of result?.results || []) missing.delete(`${row.type}:${row.name}`);
    return missing.size === 0;
  } catch {
    return false;
  }
}
