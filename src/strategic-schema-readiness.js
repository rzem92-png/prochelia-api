const REQUIRED = new Set([
  "table:promotions",
  "table:promotion_recommendations",
  "table:commercial_events",
  "table:market_signals",
  "table:client_value_scores",
  "table:strategic_alerts",
  "index:idx_promotions_active",
  "index:idx_promotion_reco_status",
  "index:idx_commercial_events",
  "index:idx_market_signals"
]);

export async function strategicSchemaReady(db) {
  if (!db) return false;
  try {
    const result = await db.prepare(
      "SELECT type, name FROM sqlite_master WHERE (type='table' AND name IN ('promotions','promotion_recommendations','commercial_events','market_signals','client_value_scores','strategic_alerts')) OR (type='index' AND name IN ('idx_promotions_active','idx_promotion_reco_status','idx_commercial_events','idx_market_signals'))"
    ).all();
    const missing = new Set(REQUIRED);
    for (const row of result?.results || []) missing.delete(`${row.type}:${row.name}`);
    return missing.size === 0;
  } catch {
    return false;
  }
}
