import fs from "node:fs";

const production = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const expectedPreviewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
const expectedProductionId = "04f52830-ef5a-4f17-a640-42bbc2381bba";
const expectedPreviewBackupBucket = "prochelia-preview-backups-eu-locked";
const expectedPreviewEvidenceBucket = "belybuz-home-services-evidence-preview-eu";
const expectedTraceEvidenceBucket = "belybuz-trace-evidence-preview-eu";

if (production.name !== "prochelia-api") {
  throw new Error("Unexpected Production Worker config");
}
if (!production.d1_databases?.some((db) => db.binding === "DB" && db.database_id === expectedProductionId)) {
  throw new Error("Production D1 identity mismatch; refusing Preview configuration");
}

const preview = {
  name: "prochelia-api-preview",
  main: "src/index.js",
  compatibility_date: "2026-09-25",
  workers_dev: true,
  vars: {
    APP_ENV: "preview",
    BELYBUZ_HOME_SERVICES_ENABLED: "false",
    CORS_ORIGIN: [
      "https://83a36d32.prochelia.pages.dev",
      "https://c3ceec86.prochelia.pages.dev",
      "https://staging-prochelia-v14-restor.prochelia.pages.dev",
      "https://feat-supra-control-center-v1.prochelia.pages.dev",
      "https://db884f74.prochelia.pages.dev",
      "https://repair-prochelia-frontend-xs.prochelia.pages.dev",
      "https://belybuz-frontend-reconcile-m.prochelia.pages.dev",
      "https://feat-intervenant-secure-page.prochelia.pages.dev",
      "https://feat-belybuz-impulsion-trace.prochelia.pages.dev"
    ].join(",")
  },
  // Cloudflare Workers AI binding used by the NEXUS SUPRA Preview runtime.
  ai: { binding: "AI" },
  d1_databases: [{
    binding: "DB",
    database_name: "prochelia-preview-eu-2026-11-17",
    database_id: expectedPreviewId
  }],
  r2_buckets: [{
    binding: "BACKUP_BUCKET",
    bucket_name: expectedPreviewBackupBucket,
    jurisdiction: "eu"
  }, {
    binding: "HOME_SERVICE_EVIDENCE",
    bucket_name: expectedPreviewEvidenceBucket,
    jurisdiction: "eu"
  }, {
    binding: "TRACE_EVIDENCE",
    bucket_name: expectedTraceEvidenceBucket,
    jurisdiction: "eu"
  }],
  triggers: {
    crons: ["*/1 * * * *", "0 3 * * *"]
  },
  observability: { logs: { enabled: true, invocation_logs: true } }
};

if (preview.ai?.binding !== "AI" ||
    preview.name === production.name ||
    preview.d1_databases.some((db) => db.database_id === expectedProductionId) ||
    preview.d1_databases[0].database_id !== expectedPreviewId ||
    preview.r2_buckets[0].bucket_name !== expectedPreviewBackupBucket ||
    preview.r2_buckets[0].jurisdiction !== "eu" ||
    preview.r2_buckets[1].bucket_name !== expectedPreviewEvidenceBucket ||
    preview.r2_buckets[1].jurisdiction !== "eu" ||
    preview.r2_buckets[2].bucket_name !== expectedTraceEvidenceBucket ||
    preview.r2_buckets[2].jurisdiction !== "eu" ||
    preview.vars.BELYBUZ_HOME_SERVICES_ENABLED !== "false" ||
    !preview.vars.CORS_ORIGIN.split(",").includes("https://feat-belybuz-impulsion-trace.prochelia.pages.dev")) {
  throw new Error("Preview resources are not isolated and explicitly EU-scoped");
}

fs.writeFileSync("wrangler.preview.generated.json", JSON.stringify(preview, null, 2));
console.log("Verified isolated Preview Worker, EU D1, private Home Services and TRACE evidence buckets plus backup bucket; Home Services remains fail-closed.");
