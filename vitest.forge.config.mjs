import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.forge-test.jsonc" }
    })
  ],
  test: {
    include: ["tests/workerd/forge-runtime.test.mjs"],
    testTimeout: 15000,
    hookTimeout: 15000
  }
});
