import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("candidate creation validates identity, qualifications, score and radius", () => {
  const start = source.indexOf("async function recruitmentCandidateCreate(request,env){");
  const end = source.indexOf("\nasync function recruitmentSheet", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  for (const code of ["INVALID_CANDIDATE_IDENTITY","INVALID_CANDIDATE_QUALIFICATIONS","INVALID_CANDIDATE_SCORE","INVALID_CANDIDATE_RADIUS"]) {
    assert.ok(body.includes(code), `missing validation: ${code}`);
  }
  assert.match(body, /rawQualifications\.length>30/);
  assert.match(body, /radiusInput>500/);
});

test("candidate and initial screening task are inserted in one D1 batch", () => {
  const start = source.indexOf("async function recruitmentCandidateCreate(request,env){");
  const end = source.indexOf("\nasync function recruitmentSheet", start);
  const body = source.slice(start, end);
  assert.match(body, /await env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO recruitment_candidates/);
  assert.match(body, /INSERT INTO recruitment_tasks/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==3"));
  assert.ok(body.includes("results.some"));
  assert.doesNotMatch(body, /await journal/);
  assert.doesNotMatch(body, /INSERT INTO recruitment_candidates[\s\S]*?\.run\(\)[\s\S]*?INSERT INTO recruitment_tasks/);
});


test("commercial prospect and mandatory audit are inserted in one checked D1 batch", () => {
  const start = source.indexOf("async function commercialProspectCreate(request,env){");
  const end = source.indexOf("\nasync function commercialProspectSheet", start);
  assert.ok(start >= 0 && end > start, "commercial prospect handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO commercial_prospects/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("results.some"));
  assert.doesNotMatch(body, /await journal/);
  assert.match(source, /CREATE TABLE IF NOT EXISTS activity_journal/);
});


test("finance entry creation and mandatory audit are one checked D1 batch", () => {
  const start = source.indexOf("async function financeEntryCreate(request,env) {");
  const end = source.indexOf("\nasync function financeProblemCreate", start);
  assert.ok(start >= 0 && end > start, "finance entry handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO finance_workspace_entries/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("results.some"));
  assert.doesNotMatch(body, /await journal/);
});

test("finance problem creation and mandatory audit are one checked D1 batch", () => {
  const start = source.indexOf("async function financeProblemCreate(request,env) {");
  const end = source.indexOf("\nasync function financeProblemResolve", start);
  assert.ok(start >= 0 && end > start, "finance problem create handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO finance_resolution_cases/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("results.some"));
  assert.doesNotMatch(body, /await journal/);
});

test("finance problem resolution writes conditional audit and state transition atomically", () => {
  const start = source.indexOf("async function financeProblemResolve(request,env) {");
  const end = source.indexOf("\nasync function handleFinanceWorkspace", start);
  assert.ok(start >= 0 && end > start, "finance problem resolve handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO activity_journal[\s\S]*?WHERE EXISTS/);
  assert.match(body, /UPDATE finance_resolution_cases[\s\S]*?WHERE id=\? AND status=\?/);
  assert.ok(body.includes("FINANCE_PROBLEM_RESOLVE_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});

test("finance export log and audit are committed together", () => {
  const start = source.indexOf("async function financeExport(request,env) {");
  const end = source.indexOf("\nasync function financeEntryCreate", start);
  assert.ok(start >= 0 && end > start, "finance export handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO finance_export_log/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("FINANCE_EXPORT_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});

test("finance schema guarantees the audit table before finance mutations", () => {
  const start = source.indexOf("async function ensureFinanceWorkspaceSchema(env)");
  const end = source.indexOf("\nfunction financeRoleAllowed", start);
  assert.ok(start >= 0 && end > start);
  assert.match(source.slice(start, end), /CREATE TABLE IF NOT EXISTS activity_journal/);
});


test("loyalty event, balance increment and audit are atomic and retry-safe", () => {
  const start = source.indexOf("async function loyaltyUpdate(request, env) {");
  const end = source.indexOf("\nasync function qualityCreate", start);
  assert.ok(start >= 0 && end > start, "loyalty handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO loyalty_events/);
  assert.match(body, /ON CONFLICT\(actor_id,idempotency_key\)[\s\S]*?DO NOTHING/);
  assert.match(body, /Idempotency-Key/);
  assert.match(body, /IDEMPOTENCY_KEY_PAYLOAD_CONFLICT/);
  assert.match(body, /LOYALTY_RESULT_UNAVAILABLE_RETRY_SAME_KEY/);
  assert.match(body, /WHERE EXISTS \(SELECT 1 FROM loyalty_events WHERE id=\?/);
  assert.match(body, /INSERT INTO loyalty_balances[\s\S]*?WHERE EXISTS[\s\S]*?WHERE NOT EXISTS/);
  assert.match(body, /UPDATE loyalty_balances SET points=points\+\?/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==4"));
  assert.ok(body.includes("LOYALTY_UPDATE_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
  assert.match(body, /INVALID_LOYALTY_ADJUSTMENT/);
  assert.match(source, /idx_loyalty_events_actor_idempotency/);
  assert.match(source, /actor_id TEXT, idempotency_key TEXT/);
});


test("operational schema guarantees activity journal before operational mutations", () => {
  const start = source.indexOf("async function ensureOperationalSchema(env)");
  const end = source.indexOf("\nasync function tableExists", start);
  assert.ok(start >= 0 && end > start);
  assert.match(source.slice(start, end), /CREATE TABLE IF NOT EXISTS activity_journal/);
});

test("quality event and mandatory audit are inserted in one checked D1 batch", () => {
  const start = source.indexOf("async function qualityCreate(request, env) {");
  const end = source.indexOf("\nasync function capacityDashboard", start);
  assert.ok(start >= 0 && end > start, "quality handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO quality_events/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("QUALITY_EVENT_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});


test("operational case, Copilot record and audit are one checked D1 batch", () => {
  const start = source.indexOf("async function createOperationalCase(request, env) {");
  const end = source.indexOf("\nasync function getTableColumns", start);
  assert.ok(start >= 0 && end > start, "operational case handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /await ensureConsolidatedSchema\(env\)/);
  assert.match(body, /await ensureOperationalSchema\(env\)/);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO operational_cases/);
  assert.match(body, /INSERT INTO copilot_log/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==3"));
  assert.ok(body.includes("OPERATIONAL_CASE_CREATE_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});


test("profession suggestion and audit are one checked D1 batch", () => {
  const start = source.indexOf("async function suggestMetier(request, env) {");
  const end = source.indexOf("\n/* ==================== V14 FINANCE STRATEGIC CORE", start);
  assert.ok(start >= 0 && end > start, "profession suggestion handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /await ensureStrategicSchema\(env\)/);
  assert.match(body, /await ensureOperationalSchema\(env\)/);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO metier_suggestions/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("METIER_SUGGESTION_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});


test("promotion creation and mandatory audit are one checked D1 batch", () => {
  const start = source.indexOf("async function createPromotion(request, env) {");
  const end = source.indexOf("\nasync function promotionList", start);
  assert.ok(start >= 0 && end > start, "promotion create handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /await ensureOperationalSchema\(env\)/);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /INSERT INTO promotions/);
  assert.match(body, /INSERT INTO activity_journal/);
  assert.ok(body.includes("results.length!==2"));
  assert.ok(body.includes("PROMOTION_CREATE_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});

test("promotion activation and audit are conditional and atomic", () => {
  const start = source.indexOf("async function activatePromotion(request, env) {");
  const end = source.indexOf("\nasync function strategicDashboard", start);
  assert.ok(start >= 0 && end > start, "promotion activation handler must exist");
  const body = source.slice(start, end);
  assert.match(body, /await ensureOperationalSchema\(env\)/);
  assert.match(body, /env\.DB\.batch\(\[/);
  assert.match(body, /UPDATE promotions SET status='ACTIVE'[\s\S]*?WHERE id=\? AND status='DRAFT'/);
  assert.match(body, /INSERT INTO activity_journal[\s\S]*?WHERE changes\(\)=1/);
  assert.ok(body.includes("PROMOTION_ACTIVATION_ATOMIC_BATCH_FAILED"));
  assert.doesNotMatch(body, /await journal/);
});
