import fs from "node:fs";

const production = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const expectedPreviewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
const expectedProductionId = "04f52830-ef5a-4f17-a640-42bbc2381bba";
const expectedPreviewBackupBucket = "prochelia-preview-backups-eu-locked";
const expectedPreviewEvidenceBucket = "belybuz-home-services-evidence-preview-eu";
const expectedNexusPreviewWorker = "belybuz-nexus-supra-preview";

if (production.name !== "prochelia-api") {
  throw new Error("Unexpected Production Worker config");
}
if (!production.d1_databases?.some((db) => db.binding === "DB" && db.database_id === expectedProductionId)) {
  throw new Error("Production D1 identity mismatch; refusing Preview configuration");
}

const preview = {
  name: "prochelia-api-preview",
  main: "src/forge-preview-entry.js",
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
      "https://belybuz-frontend-reconcile-m.prochelia.pages.dev"
    ].join(",")
  },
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
  }],
  // FORGE's durable coordination ledger and NEXUS handoff exist in Preview only.
  // Production wrangler.jsonc deliberately receives neither binding nor migration.
  durable_objects: {
    bindings: [{ name: "FORGE_RUNTIME", class_name: "ForgeRuntime" }]
  },
  migrations: [{
    tag: "forge-runtime-v1",
    new_sqlite_classes: ["ForgeRuntime"]
  }],
  services: [{
    binding: "NEXUS_SUPRA",
    service: expectedNexusPreviewWorker
  }],
  observability: { logs: { enabled: true, invocation_logs: true } }
};

if (preview.name === production.name ||
    preview.d1_databases.some((db) => db.database_id === expectedProductionId) ||
    preview.d1_databases[0].database_id !== expectedPreviewId ||
    preview.r2_buckets[0].bucket_name !== expectedPreviewBackupBucket ||
    preview.r2_buckets[0].jurisdiction !== "eu" ||
    preview.r2_buckets[1].bucket_name !== expectedPreviewEvidenceBucket ||
    preview.r2_buckets[1].jurisdiction !== "eu" ||
    preview.vars.BELYBUZ_HOME_SERVICES_ENABLED !== "false" ||
    preview.durable_objects.bindings.length !== 1 ||
    preview.durable_objects.bindings[0].name !== "FORGE_RUNTIME" ||
    preview.durable_objects.bindings[0].class_name !== "ForgeRuntime" ||
    preview.migrations.length !== 1 ||
    preview.migrations[0].tag !== "forge-runtime-v1" ||
    preview.migrations[0].new_sqlite_classes[0] !== "ForgeRuntime" ||
    preview.services.length !== 1 ||
    preview.services[0].binding !== "NEXUS_SUPRA" ||
    preview.services[0].service !== expectedNexusPreviewWorker) {
  throw new Error("Preview resources are not isolated or FORGE/NEXUS bindings are not pinned");
}

fs.writeFileSync("wrangler.preview.generated.json", JSON.stringify(preview, null, 2));
console.log("Verified isolated Preview Worker, EU D1/R2, FORGE SQLite Durable Object and NEXUS SUPRA Preview service binding; Home Services remains fail-closed.");
