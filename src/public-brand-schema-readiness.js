const REQUIRED_PUBLIC_BRAND_TABLES = ["brand_identity", "brand_assets"];

/** Read-only schema readiness for public brand identity; no request-time DDL. */
export async function publicBrandSchemaReady(db) {
  if (!db || typeof db.prepare !== "function") return false;
  for (const table of REQUIRED_PUBLIC_BRAND_TABLES) {
    try {
      const row = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").bind(table).first();
      if (!row || row.name !== table) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export { REQUIRED_PUBLIC_BRAND_TABLES };
