const MAX_FINANCE_ROWS = 5000;

/**
 * Execute a finance read and reject unavailable or truncated data.
 * A bounded query must request one sentinel row beyond the display limit;
 * otherwise a dashboard/export can silently report incomplete financial totals.
 */
export async function financeQueryRows(db, sql, params = [], source = "finance") {
  if (!db || typeof db.prepare !== "function") throw new Error("FINANCE_DATA_UNAVAILABLE");
  let result;
  try {
    const statement = db.prepare(sql);
    const bound = Array.isArray(params) && params.length ? statement.bind(...params) : statement;
    result = await bound.all();
  } catch {
    throw new Error("FINANCE_DATA_UNAVAILABLE");
  }
  if (result?.success !== true || !Array.isArray(result.results)) throw new Error("FINANCE_DATA_UNAVAILABLE");
  if (result.results.length > MAX_FINANCE_ROWS) throw new Error("FINANCE_DATA_INCOMPLETE");
  return result.results;
}

export function financeReadErrorResponse(error) {
  const code = error?.message === "FINANCE_DATA_INCOMPLETE" ? "FINANCE_DATA_INCOMPLETE" : "FINANCE_DATA_UNAVAILABLE";
  return { status: 503, body: { ok: false, error: code, message: "Les données financières ne sont pas disponibles en intégralité. Réessayez plus tard." } };
}

const REQUIRED_FINANCE_TABLES = [
  "payment_transactions",
  "payout_requests",
  "finance_workspace_entries",
  "finance_export_log",
  "finance_resolution_cases",
];

/** Read-only migration readiness check; never creates or seeds schema at request time. */
export async function financeSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("FINANCE_SCHEMA_NOT_READY");
  for (const table of REQUIRED_FINANCE_TABLES) {
    let result;
    try {
      result = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
    } catch {
      throw new Error("FINANCE_SCHEMA_NOT_READY");
    }
    if (!result || typeof result.name !== "string" || result.name !== table) throw new Error("FINANCE_SCHEMA_NOT_READY");
  }
  return true;
}
