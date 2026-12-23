import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.home-services-test-only.jsonc" },
      remoteBindings: false
    })
  ],
  test: {
    include: ["tests/nexus-supra-agent.runtime.test.mjs", "tests/home-services.runtime.test.mjs"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000
  }
});
