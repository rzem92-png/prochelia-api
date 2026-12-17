import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.preview.generated.json" },
      remoteBindings: false
    })
  ],
  test: {
    include: ["tests/home-services.runtime.test.mjs"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000
  }
});
