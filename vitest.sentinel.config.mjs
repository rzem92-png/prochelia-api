import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.sentinel-test.jsonc" }
    })
  ],
  test: {
    include: ["tests/workerd/sentinel-runtime.test.mjs"],
    testTimeout: 15000,
    hookTimeout: 15000
  }
});
