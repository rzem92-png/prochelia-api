const REQUIRED_FINAL_HARDENING_TABLES = [
  "system_config_checks",
  "idempotency_records",
  "background_jobs",
  "security_rate_limits",
  "integration_registry",
];

/** Read-only readiness for migration 0011-managed hardening tables. */
export async function finalHardeningSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_FINAL_HARDENING_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export { REQUIRED_FINAL_HARDENING_TABLES };
