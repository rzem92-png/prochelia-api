import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/apply-preview-d1-migrations.yml", import.meta.url), "utf8");
const resourceLinksMigration = await readFile(new URL("../migrations-preview-canonical/0026_organization_resource_links.sql", import.meta.url), "utf8");
const homeServicesMigration = await readFile(new URL("../migrations-preview-canonical/0028_home_services_canonical_workflow.sql", import.meta.url), "utf8");
const evidenceMigration = await readFile(new URL("../migrations-preview-canonical/0029_home_services_private_evidence.sql", import.meta.url), "utf8");

test("Preview migration is manually gated on main only", () => {
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /github\.ref == 'refs\/heads\/fix\//);
  assert.match(workflow, /inputs\.confirm_preview == 'APPLY_PREVIEW_ONLY'/);
  assert.match(workflow, /EXPECTED_DB_ID:\s*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
});
test("Preview migration workflow pins the dedicated Preview database and forbids production", () => {
  assert.match(workflow, /EXPECTED_DB_NAME:\s*prochelia-preview-eu-2026-11-17/);
  assert.match(workflow, /EXPECTED_DB_ID:\s*e3cf167c-37e1-4d72-9ac6-b3e27c14b97f/);
  assert.match(workflow, /FORBIDDEN_PRODUCTION_DB_ID:/);
  assert.match(workflow, /test "\$EXPECTED_DB_ID" != "\$FORBIDDEN_PRODUCTION_DB_ID"/);
  assert.match(workflow, /confirm_preview == 'APPLY_PREVIEW_ONLY'/);
});

test("Preview migration workflow validates the full canonical migration chain", () => {
  const expected = [
    "0000_auth_foundation.sql",
    "0001_core_business_schema.sql",
    "0002_server_pricing.sql",
    "0003_route_address_provenance.sql",
    "0004_atomic_wallet_ledger.sql",
    "0005_security_rate_limits.sql",
    "0006_copilot_schema.sql",
    "0007_trust_passport_schema.sql",
    "0008_commercial_recruitment_schema.sql",
    "0009_finance_workspace_schema.sql",
    "0010_strategic_schema.sql",
    "0011_final_hardening_schema.sql",
    "0012_national_continuity_schema.sql",
    "0013_master_complement_schema.sql",
    "0014_operational_schema.sql",
    "0015_production_security_events.sql",
    "0016_security_identity_schema.sql",
    "0017_document_security_scans.sql",
    "0018_consolidated_business_schema.sql",
    "0019_backup_verifications.sql",
    "0020_auth_login_rate_limits.sql",
    "0021_supra_audit_events.sql",
    "0022_supra_persisted_approvals.sql", "0023_organization_membership_foundation.sql",
    "0024_nullable_tenant_scope_columns.sql", "0025_payment_tenant_scope.sql", "0026_organization_resource_links.sql", "0027_data_export_jobs.sql", "0028_home_services_canonical_workflow.sql", "0029_home_services_private_evidence.sql"
  ];
  for (const migration of expected) assert.ok(workflow.includes(`"${migration}"`), `missing canonical migration ${migration}`);
});

test("Preview migration workflow encrypts and integrity-checks backup before schema writes", () => {
  const backup = workflow.indexOf("Encrypt and verify fresh backup");
  const publish = workflow.indexOf("Publish encrypted backup before any schema write");
  const apply = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(backup >= 0 && publish > backup && apply > publish);
  assert.match(workflow, /cipher-algo AES256/);
  assert.match(workflow, /sha256sum.*manifest\.sha256/);
  assert.match(workflow, /expected=.*cat.*manifest\.sha256/);
  assert.match(workflow, /actual=.*sha256sum/);
  assert.match(workflow, /test "\$expected" = "\$actual"/);
});

test("Preview post-migration verification checks identity, mission-security and rate-limit schema", () => {
  for (const name of [
    "0016_security_identity_schema.sql",
    "identity_verifications",
    "trusted_devices",
    "mission_security",
    "mission_security_attempts",
    "security_audit",
    "idx_identity_verifications_user",
    "idx_mission_security_intervenant",
    "idx_security_attempts_security",
    "idx_security_audit_mission",
    "0020_auth_login_rate_limits.sql",
    "auth_login_rate_limits",
    "idx_auth_login_rate_limits_window",
    "0021_supra_audit_events.sql",
    "supra_audit_events",
    "idx_supra_audit_events_created_at",
    "idx_supra_audit_events_actor",
    "0022_supra_persisted_approvals.sql",
    "supra_approval_requests", "supra_approval_votes", "supra_approval_events", "organization_resource_links",
    "idx_supra_approval_requests_status_expiry", "idx_supra_approval_requests_tenant_resource",
    "idx_supra_approval_votes_request", "idx_supra_approval_events_request", "idx_org_resource_links_org", "idx_org_resource_links_resource",
    "trg_supra_approval_requests_immutable", "trg_supra_approval_votes_no_update",
    "trg_supra_approval_votes_no_delete", "trg_supra_approval_events_no_update",
    "trg_supra_approval_events_no_delete", "trg_supra_approval_status_transitions",
    "trg_supra_approval_status_evidence",
    "data_export_jobs", "data_export_outbox", "data_export_audit_events",
    "idx_data_export_jobs_idempotency", "idx_data_export_jobs_queue", "idx_data_export_jobs_tenant",
    "idx_data_export_jobs_subject", "idx_data_export_jobs_expiry",
    "idx_data_export_outbox_dispatch", "idx_data_export_audit_job",
    "trg_data_export_outbox_transitions", "trg_data_export_job_initial_state",
    "trg_data_export_job_identity_immutable", "trg_data_export_job_status_transitions",
    "trg_data_export_job_audit_insert", "trg_data_export_job_audit_status",
    "trg_data_export_job_audit_redaction", "trg_data_export_audit_no_update",
    "trg_data_export_audit_no_delete",
    "home_service_requests",
    "home_service_quotes",
    "home_service_provider_checks",
    "home_service_provider_check_events",
    "home_service_assignments",
    "home_service_visits",
    "home_service_evidence",
    "home_service_disputes",
    "home_service_recurring_plans",
    "home_service_events",
    "home_service_evidence_intents",
    "home_service_evidence_objects",
    "home_service_evidence_audit_events",
    "idx_home_service_requests_tenant_status",
    "idx_home_service_requests_client",
    "idx_home_service_quotes_request",
    "idx_home_service_provider_checks_latest",
    "idx_home_service_provider_check_events_provider",
    "idx_home_service_assignments_request",
    "uq_home_service_assignment_active_request",
    "idx_home_service_visits_schedule",
    "idx_home_service_evidence_visit",
    "idx_home_service_disputes_status",
    "uq_home_service_dispute_open_request",
    "idx_home_service_recurring_due",
    "idx_home_service_events_request",
    "uq_home_service_event_quote_transition",
    "uq_home_service_event_assignment_transition",
    "uq_home_service_event_visit_transition",
    "uq_home_service_event_visit_evidence",
    "uq_home_service_event_dispute_transition",
    "idx_home_service_evidence_intents_tenant_status",
    "idx_home_service_evidence_intents_request",
    "idx_home_service_evidence_objects_tenant_status",
    "idx_home_service_evidence_audit_timeline",
    "trg_home_service_request_status_transitions",
    "trg_home_service_quote_initial_state",
    "trg_home_service_quote_acceptance",
    "trg_home_service_quote_status_transitions",
    "trg_home_service_quote_issue_requires_ready_request",
    "trg_home_service_provider_check_roles",
    "trg_home_service_provider_checks_no_update",
    "trg_home_service_provider_checks_no_delete",
    "trg_home_service_provider_check_audit",
    "trg_home_service_provider_check_events_no_update",
    "trg_home_service_provider_check_events_no_delete",
    "trg_home_service_assignment_status_transitions",
    "trg_home_service_assignment_initial_state",
    "trg_home_service_assignment_eligibility",
    "trg_home_service_visit_assignment",
    "trg_home_service_visit_no_provider_overlap",
    "trg_home_service_visit_status_transitions",
    "trg_home_service_evidence_active_actor",
    "trg_home_service_evidence_type_actor",
    "trg_home_service_evidence_no_update",
    "trg_home_service_evidence_no_delete",
    "trg_home_service_dispute_status_transitions",
    "trg_home_service_dispute_active_actor",
    "trg_home_service_request_client_role",
    "trg_home_service_recurring_client_role",
    "trg_home_service_safety_review",
    "trg_home_service_request_initial_state",
    "trg_home_service_request_no_delete",
    "trg_home_service_event_active_actor",
    "trg_home_service_events_no_update",
    "trg_home_service_events_no_delete",
    "trg_home_service_safety_review_audit",
    "trg_home_service_quote_audit",
    "trg_home_service_request_transition_dependencies",
    "trg_home_service_event_transition_state",
    "trg_home_service_provider_check_pass_requires_verified_evidence",
    "trg_home_service_provider_check_consume_verified_evidence",
    "trg_home_service_evidence_intent_creator",
    "trg_home_service_evidence_intent_initial_state",
    "trg_home_service_evidence_intent_resource_binding",
    "trg_home_service_evidence_consent_immutable",
    "trg_home_service_evidence_intent_transitions",
    "trg_home_service_evidence_intent_immutable_fields",
    "trg_home_service_evidence_intent_verification_guard",
    "trg_home_service_evidence_intent_expiry_guard",
    "trg_home_service_evidence_object_intent_guard",
    "trg_home_service_evidence_object_expiry_guard",
    "trg_home_service_evidence_object_initial_state",
    "trg_home_service_evidence_object_transitions",
    "trg_home_service_evidence_object_scan_order",
    "trg_home_service_evidence_object_scanner_attestation_guard",
    "trg_home_service_evidence_object_immutable_fields",
    "trg_home_service_evidence_intent_upload_guard",
    "trg_home_service_evidence_object_verification_guard",
    "trg_home_service_evidence_intent_audit_insert",
    "trg_home_service_evidence_intent_audit_status",
    "trg_home_service_evidence_intent_audit_consent",
    "trg_home_service_evidence_object_audit_insert",
    "trg_home_service_evidence_object_audit_update",
    "trg_home_service_evidence_audit_no_update",
    "trg_home_service_evidence_audit_no_delete"
  ]) assert.ok(workflow.includes(name), `missing post-migration verification for ${name}`);
});

test("Preview migration workflow accepts only an empty EU D1 or the 26-entry pre-resource, 27-entry pre-export, 28-entry pre-Home-Services, 29-entry pre-evidence or exact 30-entry canonical registry", () => {
  assert.match(workflow, /SELECT type, name, sql FROM sqlite_master ORDER BY type, name/);
  assert.match(workflow, /registry_present/);
  assert.match(workflow, /non_internal/);
  assert.match(workflow, /len\(local\) != 30/);
  assert.match(workflow, /remote == local/);
  assert.match(workflow, /remote == pre_resource/);
  assert.match(workflow, /remote == pre_export/);
  assert.match(workflow, /remote == pre_home/);
  assert.match(workflow, /remote == pre_evidence/);
  assert.match(workflow, /Unregistered export\/Home Services\/evidence schema objects exist before migration 0027/);
  assert.match(workflow, /migrations-preview-canonical\/0027_data_export_jobs\.sql/);
  assert.ok(workflow.indexOf("Refuse non-empty or divergent migration history before any schema write") < workflow.indexOf("Export only Preview D1 before migration"), "migration lineage preflight must run before exporting or uploading a backup");
  assert.match(workflow, /registry differs from all reviewed safe states/);
  assert.doesNotMatch(workflow, /legacy=/);
  assert.doesNotMatch(workflow, /baseline=\(local-pending\)\|legacy/);
});

test("Preview migration preflight reconciles the existing resource-link schema without overwriting it", () => {
  const guard = workflow.indexOf("expected_table");
  const backup = workflow.indexOf("Export only Preview D1 before migration");
  const migration = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(guard >= 0 && backup > guard && migration > backup);
  assert.match(workflow, /remote == pre_export/);
  assert.match(workflow, /organization_resource_links exists with an unreviewed schema/);
  assert.match(workflow, /idx_org_resource_links_org/);
  assert.match(workflow, /idx_org_resource_links_resource/);
  assert.match(workflow, /idx_organizations_status/);
  assert.match(resourceLinksMigration, /CREATE TABLE IF NOT EXISTS organization_resource_links/);
  assert.match(resourceLinksMigration, /CREATE INDEX IF NOT EXISTS idx_organizations_status/);
});

test("Preview migration workflow verifies the final registry exactly after applying the pending migrations", () => {
  assert.match(workflow, /Verify exact reviewed Preview migration registry after apply/);
  assert.match(workflow, /expected=local/);
  assert.match(workflow, /remote != expected/);
  assert.doesNotMatch(workflow, /legacy=/);
  assert.match(workflow, /final Preview migration registry exactly matches/);
});

test("Preview D1 migration requires an encrypted R2 EU backup round-trip before any schema write", () => {
  assert.match(workflow, /AWS_ACCESS_KEY_ID: \$\{\{ secrets\.R2_EU_ACCESS_KEY_ID \}\}/);
  assert.match(workflow, /AWS_SECRET_ACCESS_KEY: \$\{\{ secrets\.R2_EU_SECRET_ACCESS_KEY \}\}/);
  assert.match(workflow, /R2_BUCKET: prochelia-preview-backups-eu-locked/);
  assert.match(workflow, /R2_ENDPOINT: https:\/\/f2a79e9fa41566a8ec80fb24c02c60eb\.eu\.r2\.cloudflarestorage\.com/);
  const upload = workflow.indexOf("Upload encrypted backup and manifest to private R2 EU bucket");
  const verify = workflow.indexOf("Download R2 backup and verify encrypted round-trip");
  const artifact = workflow.indexOf("Publish encrypted backup before any schema write");
  const apply = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(upload >= 0 && verify > upload && artifact > verify && apply > artifact);
  assert.match(workflow, /PRAGMA integrity_check/);
  assert.match(workflow, /R2 round-trip checksum mismatch/);
  assert.ok(workflow.includes("roundtrip-restore.sqlite"));
  assert.match(workflow, /R2 round-trip SQLite restore integrity_check failed/);
});

test("Preview migration refuses D1 export unless 90-day Object Lock covers the backup prefix", () => {
  const lock = workflow.indexOf("Require 90-day Object Lock for Preview backup prefix before export");
  const exportStep = workflow.indexOf("Export only Preview D1 before migration");
  assert.ok(lock >= 0 && exportStep > lock);
  assert.match(workflow, /condition\.maxAgeSeconds >= 7776000/);
  assert.match(workflow, /prefix == "preview-d1\/" /);
  assert.match(workflow, /refusing backup, D1 export and migration/);
});

test("Preview migration refuses to export D1 unless R2 bucket jurisdiction is verified as EU", () => {
  const eu = workflow.indexOf("Verify R2 backup bucket EU jurisdiction before exporting sensitive D1 data");
  const exportStep = workflow.indexOf("Export only Preview D1 before migration");
  const upload = workflow.indexOf("Upload encrypted backup and manifest to private R2 EU bucket");
  const apply = workflow.indexOf("Apply migrations to Preview D1 only");
  assert.ok(eu >= 0 && exportStep > eu && upload > exportStep && apply > upload);
  assert.match(workflow, /cf-r2-jurisdiction: eu/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
});


test("Preview migration workflow checks out the exact dispatched source commit", () => {
  assert.match(workflow, /ref: \$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(workflow, /ref: integration\/nexus-supra-core-preview-2026-11-16/);
  assert.match(workflow, /0021_supra_audit_events\.sql/);
  assert.match(workflow, /0022_supra_persisted_approvals\.sql/);
  assert.match(workflow, /0023_organization_membership_foundation\.sql/);
  assert.match(workflow, /0024_nullable_tenant_scope_columns\.sql/);
  assert.match(workflow, /0025_payment_tenant_scope\.sql/);
});

test("Preview migration workflow verifies every persisted approval table, index and trigger", () => {
  for (const name of [
    "supra_approval_requests",
    "supra_approval_votes",
    "supra_approval_events",
    "idx_supra_approval_requests_status_expiry",
    "idx_supra_approval_requests_tenant_resource",
    "idx_supra_approval_votes_request",
    "idx_supra_approval_events_request",
    "trg_supra_approval_requests_immutable",
    "trg_supra_approval_votes_no_update",
    "trg_supra_approval_votes_no_delete",
    "trg_supra_approval_events_no_update",
    "trg_supra_approval_events_no_delete",
    "trg_supra_approval_status_transitions",
    "trg_supra_approval_status_evidence"
  ]) assert.ok(workflow.includes(name), `missing persisted approval schema verification: ${name}`);
  assert.match(workflow, /actual_triggers != expected_triggers/);
});

test("Preview migration commands use only the dedicated migration-only D1 config", () => {
  assert.match(workflow, /Path\("wrangler\.preview-migrations\.jsonc"\)/);
  assert.match(workflow, /db\["binding"\] == "PREVIEW_DB"/);
  assert.match(workflow, /db\["migrations_dir"\] == "migrations-preview-canonical"/);
  assert.match(workflow, /--config wrangler\.preview-migrations\.jsonc/);
  assert.doesNotMatch(workflow, /--config wrangler\.jsonc/);
  assert.doesNotMatch(workflow, /Path\("wrangler\.jsonc"\)/);
});

test("all 30 canonical migrations required by the remote apply gate physically exist in the checked-out source", async () => {
  const expected = [
    "0000_auth_foundation.sql", "0001_core_business_schema.sql", "0002_server_pricing.sql",
    "0003_route_address_provenance.sql", "0004_atomic_wallet_ledger.sql",
    "0005_security_rate_limits.sql", "0006_copilot_schema.sql",
    "0007_trust_passport_schema.sql", "0008_commercial_recruitment_schema.sql",
    "0009_finance_workspace_schema.sql", "0010_strategic_schema.sql",
    "0011_final_hardening_schema.sql", "0012_national_continuity_schema.sql",
    "0013_master_complement_schema.sql", "0014_operational_schema.sql",
    "0015_production_security_events.sql", "0016_security_identity_schema.sql",
    "0017_document_security_scans.sql", "0018_consolidated_business_schema.sql",
    "0019_backup_verifications.sql", "0020_auth_login_rate_limits.sql",
    "0021_supra_audit_events.sql", "0022_supra_persisted_approvals.sql",
    "0023_organization_membership_foundation.sql",
    "0024_nullable_tenant_scope_columns.sql",
    "0025_payment_tenant_scope.sql", "0026_organization_resource_links.sql", "0027_data_export_jobs.sql",
    "0028_home_services_canonical_workflow.sql", "0029_home_services_private_evidence.sql"
  ];
  const actual = new Set(await readdir(new URL("../migrations-preview-canonical/", import.meta.url)));
  const missing = expected.filter(name => !actual.has(name));
  assert.deepEqual(missing, [], "migration apply must not proceed with missing canonical source files");

  assert.match(workflow, /canonical_dir = Path\("migrations-preview-canonical"\)/);
  assert.match(workflow, /Missing canonical migration/);
  assert.doesNotMatch(workflow, /p = Path\("migrations"\) \/ name/);
});

test("Preview migration refuses export unless the exact D1 database has explicit EU jurisdiction", () => {
  const gate = workflow.indexOf("Verify Preview D1 identity and EU jurisdiction before export");
  const exportStep = workflow.indexOf("Export only Preview D1 before migration");
  assert.ok(gate >= 0 && exportStep > gate, "D1 jurisdiction gate must precede export");
  assert.match(workflow, /database\/\$EXPECTED_DB_ID/);
  assert.match(workflow, /\.result\.uuid == \$id/);
  assert.match(workflow, /\.result\.name == \$name/);
  assert.match(workflow, /\.result\.jurisdiction == "eu"/);
  assert.match(workflow, /refusing export and migration/);
});


test("Preview D1 metadata guard strips only CR/LF from the Cloudflare API token", () => {
  const gate = workflow.slice(
    workflow.indexOf("Verify Preview D1 identity and EU jurisdiction before export"),
    workflow.indexOf("Export only Preview D1 before migration")
  );
  assert.match(gate, /tr -d '\\r\\n'/);
  assert.doesNotMatch(gate, /tr -d '\\\\r\\\\n'/);
  assert.match(gate, /Authorization: Bearer \$token/);
  assert.doesNotMatch(workflow, /tr -d '\\\\r\\\\n'/, "no workflow step may use the over-escaped token sanitizer");
});

test("restore workflows recognize the new EU Preview backup and never target Preview for restore", async () => {
  const [restore, restoreV2, verify, verifyV2, productionRestore] = await Promise.all([
    readFile(new URL("../.github/workflows/restore-preview-d1-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/restore-preview-d1-test-v2.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/verify-restored-d1-test.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/verify-restore-v2-integrity.yml", import.meta.url), "utf8"),
    readFile(new URL("../.github/workflows/restore-production-backup-isolated-test.yml", import.meta.url), "utf8")
  ]);
  const previewName = "prochelia-preview-eu-2026-11-17";
  const previewId = "e3cf167c-37e1-4d72-9ac6-b3e27c14b97f";
  assert.ok(restore.includes(`database=${previewName}`));
  assert.ok(restoreV2.includes(`database=${previewName}`));
  for (const workflow of [restore, restoreV2, verify, verifyV2, productionRestore]) {
    assert.ok(workflow.includes(previewId), "restore/verification target guard must forbid EU Preview D1");
  }
});

test("Preview post-migration registry expects each tenant migration exactly once", () => {
  const start = workflow.indexOf("expected_migrations=sorted([");
  const end = workflow.indexOf("\n          ])", start);
  assert.ok(start >= 0 && end > start, "expected exact remote migration inventory block");
  const block = workflow.slice(start, end);
  const names = [...block.matchAll(/"([^"]+\.sql)"/g)].map(item => item[1]);
  assert.deepEqual(names, [
    "0016_security_identity_schema.sql",
    "0020_auth_login_rate_limits.sql",
    "0021_supra_audit_events.sql",
    "0022_supra_persisted_approvals.sql",
    "0023_organization_membership_foundation.sql",
    "0024_nullable_tenant_scope_columns.sql",
    "0025_payment_tenant_scope.sql",
    "0026_organization_resource_links.sql",
    "0027_data_export_jobs.sql",
    "0028_home_services_canonical_workflow.sql",
    "0029_home_services_private_evidence.sql"
  ]);
  assert.equal(new Set(names).size, names.length, "migration registry must not contain duplicate names");
});

test("Preview migration workflow pins the Home Services and private evidence schemas after export", () => {
  for (const name of [
    "home_service_requests",
    "home_service_quotes",
    "home_service_provider_checks",
    "home_service_provider_check_events",
    "home_service_assignments",
    "home_service_visits",
    "home_service_evidence",
    "home_service_disputes",
    "home_service_recurring_plans",
    "home_service_events",
    "idx_home_service_requests_tenant_status",
    "idx_home_service_requests_client",
    "idx_home_service_quotes_request",
    "idx_home_service_provider_checks_latest",
    "idx_home_service_provider_check_events_provider",
    "idx_home_service_assignments_request",
    "uq_home_service_assignment_active_request",
    "idx_home_service_visits_schedule",
    "idx_home_service_evidence_visit",
    "idx_home_service_disputes_status",
    "uq_home_service_dispute_open_request",
    "idx_home_service_recurring_due",
    "idx_home_service_events_request",
    "uq_home_service_event_quote_transition",
    "uq_home_service_event_assignment_transition",
    "uq_home_service_event_visit_transition",
    "uq_home_service_event_visit_evidence",
    "uq_home_service_event_dispute_transition",
    "trg_home_service_request_status_transitions",
    "trg_home_service_quote_initial_state",
    "trg_home_service_quote_acceptance",
    "trg_home_service_quote_status_transitions",
    "trg_home_service_quote_issue_requires_ready_request",
    "trg_home_service_provider_check_roles",
    "trg_home_service_provider_checks_no_update",
    "trg_home_service_provider_checks_no_delete",
    "trg_home_service_provider_check_audit",
    "trg_home_service_provider_check_events_no_update",
    "trg_home_service_provider_check_events_no_delete",
    "trg_home_service_assignment_status_transitions",
    "trg_home_service_assignment_initial_state",
    "trg_home_service_assignment_eligibility",
    "trg_home_service_visit_assignment",
    "trg_home_service_visit_no_provider_overlap",
    "trg_home_service_visit_status_transitions",
    "trg_home_service_evidence_active_actor",
    "trg_home_service_evidence_type_actor",
    "trg_home_service_evidence_no_update",
    "trg_home_service_evidence_no_delete",
    "trg_home_service_dispute_status_transitions",
    "trg_home_service_dispute_active_actor",
    "trg_home_service_request_client_role",
    "trg_home_service_recurring_client_role",
    "trg_home_service_safety_review",
    "trg_home_service_request_initial_state",
    "trg_home_service_request_no_delete",
    "trg_home_service_event_active_actor",
    "trg_home_service_events_no_update",
    "trg_home_service_events_no_delete",
    "trg_home_service_safety_review_audit",
    "trg_home_service_quote_audit",
    "trg_home_service_request_transition_dependencies",
    "trg_home_service_event_transition_state",
    "home_service_evidence_intents",
    "home_service_evidence_objects",
    "home_service_evidence_audit_events",
    "idx_home_service_evidence_intents_tenant_status",
    "idx_home_service_evidence_intents_request",
    "idx_home_service_evidence_objects_tenant_status",
    "idx_home_service_evidence_audit_timeline",
    "trg_home_service_provider_check_pass_requires_verified_evidence",
    "trg_home_service_provider_check_consume_verified_evidence",
    "trg_home_service_evidence_intent_creator",
    "trg_home_service_evidence_intent_initial_state",
    "trg_home_service_evidence_intent_resource_binding",
    "trg_home_service_evidence_consent_immutable",
    "trg_home_service_evidence_intent_transitions",
    "trg_home_service_evidence_intent_immutable_fields",
    "trg_home_service_evidence_intent_verification_guard",
    "trg_home_service_evidence_intent_expiry_guard",
    "trg_home_service_evidence_object_intent_guard",
    "trg_home_service_evidence_object_expiry_guard",
    "trg_home_service_evidence_object_initial_state",
    "trg_home_service_evidence_object_transitions",
    "trg_home_service_evidence_object_scan_order",
    "trg_home_service_evidence_object_immutable_fields",
    "trg_home_service_evidence_intent_upload_guard",
    "trg_home_service_evidence_object_verification_guard",
    "trg_home_service_evidence_intent_audit_insert",
    "trg_home_service_evidence_intent_audit_status",
    "trg_home_service_evidence_intent_audit_consent",
    "trg_home_service_evidence_object_audit_insert",
    "trg_home_service_evidence_object_audit_update",
    "trg_home_service_evidence_audit_no_update",
    "trg_home_service_evidence_audit_no_delete"
  ]) assert.ok(workflow.includes(name), `missing Home Services/evidence verification: ${name}`);
  assert.match(workflow, /verify_ddl\("migrations-preview-canonical\/0028_home_services_canonical_workflow\.sql"/);
  assert.match(workflow, /verify_ddl\("migrations-preview-canonical\/0029_home_services_private_evidence\.sql"/);
  assert.match(homeServicesMigration, /CREATE TABLE IF NOT EXISTS home_service_requests/);
  assert.match(evidenceMigration, /CREATE TABLE IF NOT EXISTS home_service_evidence_intents/);
});
