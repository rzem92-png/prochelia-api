import path from "node:path";
import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    cloudflareTest(async () => {
      const migrations = await readD1Migrations(
        path.join(root, "migrations-preview-canonical")
      );
      if (migrations.length !== 28) {
        throw new Error(`Expected 28 canonical Preview migrations, found ${migrations.length}`);
      }
      return {
        wrangler: { configPath: "./wrangler.jsonc" },
        remoteBindings: false,
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations }
        }
      };
    })
  ],
  test: {
    include: ["tests/mission-routes.runtime.test.mjs"],
    setupFiles: ["./tests/apply-canonical-migrations.setup.mjs"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000
  }
});
