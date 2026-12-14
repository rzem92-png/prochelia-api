import fs from "node:fs";

const production = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const expectedPreviewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
const expectedProductionId = "04f52830-ef5a-4f17-a640-42bbc2381bba";

if (production.name !== "prochelia-api") {
  throw new Error("Unexpected Production Worker config");
}
if (!production.d1_databases?.some((db) => db.binding === "DB" && db.database_id === expectedProductionId)) {
  throw new Error("Production D1 identity mismatch; refusing Preview configuration");
}

const productionRateLimits = [
  { name: "BELYBUZ_EDGE_SENSITIVE_LIMITER", namespace_id: "981001", limit: 20 },
  { name: "BELYBUZ_EDGE_GENERAL_LIMITER", namespace_id: "981002", limit: 120 }
];
for (const expected of productionRateLimits) {
  const actual = production.ratelimits?.find((item) => item.name === expected.name);
  if (!actual || actual.namespace_id !== expected.namespace_id ||
      actual.simple?.limit !== expected.limit || actual.simple?.period !== 60) {
    throw new Error("Production edge rate-limit binding mismatch; refusing Preview configuration");
  }
}

const preview = {
  name: "prochelia-api-preview",
  main: "src/index.js",
  compatibility_date: "2026-09-25",
  workers_dev: true,
  vars: {
    APP_ENV: "preview",
    BELYBUZ_DEMO_PROVISIONING: "true",
    CORS_ORIGIN: [
      "https://83a36d32.prochelia.pages.dev",
      "https://c3ceec86.prochelia.pages.dev",
      "https://staging-prochelia-v14-restor.prochelia.pages.dev",
      "https://feat-supra-control-center-v1.prochelia.pages.dev",
      "https://db884f74.prochelia.pages.dev",
      "https://repair-prochelia-frontend-xs.prochelia.pages.dev",
      "https://belybuz-pages-bff-readonly-p.prochelia.pages.dev"
    ].join(",")
  },
  d1_databases: [{
    binding: "DB",
    database_name: "prochelia-preview-eu-2026-11-17",
    database_id: expectedPreviewId
  }],
  r2_buckets: [{
    binding: "BACKUP_BUCKET",
    bucket_name: "belybuz-preview-worker-backups-eu",
    jurisdiction: "eu"
  }],
  ratelimits: [
    {
      name: "BELYBUZ_EDGE_SENSITIVE_LIMITER",
      namespace_id: "981011",
      simple: { limit: 20, period: 60 }
    },
    {
      name: "BELYBUZ_EDGE_GENERAL_LIMITER",
      namespace_id: "981012",
      simple: { limit: 120, period: 60 }
    }
  ],
  observability: { logs: { enabled: true, invocation_logs: true } }
};

if (preview.name === production.name ||
    preview.d1_databases.some((db) => db.database_id === expectedProductionId) ||
    preview.d1_databases[0].database_id !== expectedPreviewId ||
    preview.r2_buckets[0].jurisdiction !== "eu" ||
    preview.ratelimits?.length !== 2 ||
    preview.ratelimits[0].namespace_id === production.ratelimits[0].namespace_id ||
    preview.ratelimits[1].namespace_id === production.ratelimits[1].namespace_id) {
  throw new Error("Preview resources are not isolated and explicitly EU-scoped");
}

fs.writeFileSync("wrangler.preview.generated.json", JSON.stringify(preview, null, 2));
console.log("Verified isolated Preview Worker, EU D1 and EU R2 bindings.");
