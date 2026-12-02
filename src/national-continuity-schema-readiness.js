const REQUIRED_NATIONAL_CONTINUITY_TABLES = [
  "platform_scale_config",
  "backup_runs",
  "backup_objects",
];

/** Read-only readiness for migration 0012-managed national continuity tables. */
export async function nationalContinuitySchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_NATIONAL_CONTINUITY_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export { REQUIRED_NATIONAL_CONTINUITY_TABLES };
