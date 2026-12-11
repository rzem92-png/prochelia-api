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

console.log("PASS: all 28 canonical migrations are registered in the isolated local D1 database.");
