import fs from "node:fs";

const production = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const expectedPreviewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
const expectedProductionId = "04f52830-ef5a-4f17-a640-42bbc2381bba";
const sourceSha = process.env.PREVIEW_SOURCE_SHA ?? "";
const pagesOrigin = process.env.PREVIEW_PAGES_ORIGIN ?? "";

if (!/^[0-9a-f]{40}$/i.test(sourceSha)) {
  throw new Error("PREVIEW_SOURCE_SHA must be an exact 40-character Git commit SHA");
}
if (!/^https:\/\/[a-z0-9-]+\.prochelia\.pages\.dev$/i.test(pagesOrigin)) {
  throw new Error("PREVIEW_PAGES_ORIGIN must be one exact Prochelia Pages Preview origin");
}
if (production.name !== "prochelia-api") {
  throw new Error("Unexpected Production Worker config");
}
if (!production.d1_databases?.some((db) => db.binding === "DB" && db.database_id === expectedProductionId)) {
  throw new Error("Production D1 identity mismatch; refusing Preview configuration");
}

const workerName = `belybuz-api-candidate-${sourceSha.slice(0, 12).toLowerCase()}`;
const preview = {
  name: workerName,
  main: "src/index.js",
  compatibility_date: "2026-09-25",
  // The candidate is reachable only through an explicitly configured Service Binding.
  // Do not publish a public workers.dev endpoint.
  workers_dev: false,
  vars: {
    APP_ENV: "preview",
    CORS_ORIGIN: pagesOrigin
  },
  d1_databases: [{
    binding: "DB",
    database_name: "prochelia-preview-eu-2026-11-17",
    database_id: expectedPreviewId
  }],
  // No R2 binding until the EU backup bucket's retention/Object Lock policy
  // has been independently verified. Backup routes must remain fail-closed.
  observability: { logs: { enabled: true, invocation_logs: true } }
};

if (preview.name === production.name ||
    !preview.name.startsWith("belybuz-api-candidate-") ||
    preview.d1_databases[0].database_id !== expectedPreviewId ||
    preview.d1_databases.some((db) => db.database_id === expectedProductionId) ||
    preview.workers_dev !== false ||
    preview.vars.APP_ENV !== "preview" ||
    preview.r2_buckets !== undefined) {
  throw new Error("Candidate Preview resources are not isolated and private");
}

fs.writeFileSync("wrangler.preview.candidate.generated.json", JSON.stringify(preview, null, 2));
console.log(`Verified private candidate Worker ${workerName}, dedicated Preview D1, no R2 binding.`);
