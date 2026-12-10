const REQUIRED_OBJECTS = new Set([
  "table:platform_scale_config",
  "table:backup_runs",
  "table:backup_objects",
  "index:idx_backup_runs_date",
  "index:idx_backup_objects_run",
  "index:idx_scale_key"
]);
const REQUIRED_SETTINGS = [
  "maxPageSize",
  "defaultPageSize",
  "importBatchSize",
  "noArtificialUserCap",
  "cursorPaginationRecommended",
  "documentsStorage",
  "backupFrequency",
  "backupRetentionDays"
];

export async function nationalContinuitySchemaReady(db) {
  if (!db) return false;
  try {
    const objects = await db.prepare(
      "SELECT type, name FROM sqlite_master WHERE (type='table' AND name IN ('platform_scale_config','backup_runs','backup_objects')) OR (type='index' AND name IN ('idx_backup_runs_date','idx_backup_objects_run','idx_scale_key'))"
    ).all();
    const missing = new Set(REQUIRED_OBJECTS);
    for (const row of objects?.results || []) missing.delete(`${row.type}:${row.name}`);
    if (missing.size) return false;
    const settings = await db.prepare(
      "SELECT key FROM platform_scale_config WHERE key IN ('maxPageSize','defaultPageSize','importBatchSize','noArtificialUserCap','cursorPaginationRecommended','documentsStorage','backupFrequency','backupRetentionDays')"
    ).all();
    const present = new Set((settings?.results || []).map(row => row.key));
    return REQUIRED_SETTINGS.every(key => present.has(key));
  } catch {
    return false;
  }
}
