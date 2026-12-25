import fs from "node:fs";

const path = "wrangler.preview.generated.json";
const config = JSON.parse(fs.readFileSync(path, "utf8"));
const expectedPreviewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
const expectedProductionId = "04f52830-ef5a-4f17-a640-42bbc2381bba";

const backupBucket = config.r2_buckets?.find(bucket => bucket.binding === "BACKUP_BUCKET");
const evidenceBucket = config.r2_buckets?.find(bucket => bucket.binding === "HOME_SERVICE_EVIDENCE");
if (config.name !== "prochelia-api-preview" ||
    config.d1_databases?.length !== 1 ||
    config.d1_databases[0].database_id !== expectedPreviewId ||
    config.d1_databases.some(db => db.database_id === expectedProductionId) ||
    config.r2_buckets?.length !== 2 ||
    !backupBucket || backupBucket.bucket_name !== "prochelia-preview-backups-eu-locked" ||
    backupBucket.jurisdiction !== "eu" ||
    !evidenceBucket || evidenceBucket.bucket_name !== "belybuz-home-services-evidence-preview-eu" ||
    evidenceBucket.jurisdiction !== "eu" ||
    config.vars?.APP_ENV !== "preview" ||
    config.vars?.BELYBUZ_HOME_SERVICES_ENABLED !== "false") {
  throw new Error("Refusing to enable support outside the isolated EU Preview Worker.");
}

config.vars.SUPPORT_WORKSPACE_ENABLED = "true";
fs.writeFileSync(path, JSON.stringify(config, null, 2));
console.log("Support workspace enabled only in the isolated EU Preview Worker config.");
