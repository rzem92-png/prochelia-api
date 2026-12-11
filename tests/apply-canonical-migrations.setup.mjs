import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

if (!Array.isArray(env.TEST_MIGRATIONS) || env.TEST_MIGRATIONS.length !== 28) {
  throw new Error("Canonical D1 migration fixture is missing or incomplete");
}

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
