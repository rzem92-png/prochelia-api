const REQUIRED_SECURITY_TABLES = [
  "identity_verifications",
  "trusted_devices",
  "mission_security",
  "mission_security_attempts",
  "security_audit",
];

/** Read-only readiness for canonical migration 0016 security/identity tables. */
export async function securitySchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_SECURITY_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}
export { REQUIRED_SECURITY_TABLES };
