import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

if (!Array.isArray(env.TEST_MIGRATIONS) || env.TEST_MIGRATIONS.length !== 28) {
  throw new Error("Canonical D1 migration fixture is missing or incomplete");
}

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

const appliedCount = await env.DB.prepare(
  "SELECT COUNT(*) AS count FROM d1_migrations"
).first("count");
if (appliedCount !== 28) {
  throw new Error(`Expected 28 applied canonical migrations, found ${appliedCount}`);
}

const integrity = await env.DB.prepare("PRAGMA integrity_check").all();
const integrityValue = integrity.results?.[0]
  ? Object.values(integrity.results[0])[0]
  : null;
if (integrity.results?.length !== 1 || integrityValue !== "ok") {
  throw new Error(`Local canonical D1 integrity_check failed: ${JSON.stringify(integrity.results)}`);
}

const foreignKeys = await env.DB.prepare("PRAGMA foreign_key_check").all();
if (foreignKeys.results?.length !== 0) {
  throw new Error(`Local canonical D1 foreign_key_check failed: ${JSON.stringify(foreignKeys.results)}`);
}

console.log("PASS: all 28 canonical migrations applied; SQLite integrity and foreign-key checks are clean.");
