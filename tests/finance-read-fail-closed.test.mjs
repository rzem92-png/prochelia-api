import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("finance dashboard reads all payment, ledger and payout sources without swallowing database errors", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  assert.notEqual(start, -1, "financeRowsForUser must exist");
  assert.notEqual(end, -1, "financeRowsForUser must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /await env\.DB\.prepare\([\s\S]*?FROM \$\{paymentFrom\} WHERE \$\{where\}/);
  assert.match(body, /await ledgerQuery\.all\(\)/);
  assert.match(body, /await payoutQuery\.all\(\)/);
  assert.doesNotMatch(body, /catch\s*\(/, "database read errors must propagate instead of becoming zero totals");
});

test("finance role scopes remain explicit for global and user-owned records", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const body = source.slice(start, end);
  assert.match(body, /\['GERANTE','ADMIN','FINANCE'\]\.includes\(role\)/);
  assert.match(body, /finance_intervenant\.user_id=\?/);
  assert.match(body, /finance_client\.user_id=\?/);
  assert.match(body, /WHERE user_id=\?/);
  assert.match(body, /where = '1=0'/);
});

test("manual ledger writes are restricted to finance managers and require explicit valid direction", () => {
  const start = source.indexOf("async function financeEntryCreate(request,env) {");
  const end = source.indexOf("\nasync function financeProblemCreate", start);
  assert.notEqual(start, -1, "financeEntryCreate must exist");
  assert.notEqual(end, -1, "financeEntryCreate must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /!\['GERANTE','ADMIN','FINANCE'\]\.includes\(role\)/);
  assert.match(body, /\['IN','OUT'\]\.includes\(direction\)/);
  assert.match(body, /Number\.isSafeInteger\(amount\)/);
  assert.match(body, /FINANCE_WRITE_FORBIDDEN/);
});

test("finance case resolution requires manager approval and uses a compare-and-set transition", () => {
  const start = source.indexOf("async function financeProblemResolve(request,env) {");
  const end = source.indexOf("\nasync function handleFinanceWorkspace", start);
  assert.notEqual(start, -1, "financeProblemResolve must exist");
  assert.notEqual(end, -1, "financeProblemResolve must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /if\(approved&&!manager\)return json\(\{ok:false,error:'MANAGER_APPROVAL_REQUIRED'/);
  assert.match(body, /WHERE id=\? AND status=\?/);
  assert.match(body, /CASE_STATE_CONFLICT/);
  assert.match(body, /CASE_ALREADY_CLOSED/);
});

test("finance exports validate formats and periods, scope ledger totals to the selected period, and neutralize CSV formulas", () => {
  const start = source.indexOf("async function financeExport(request,env) {");
  const end = source.indexOf("\nasync function financeEntryCreate", start);
  assert.notEqual(start, -1, "financeExport must exist");
  assert.notEqual(end, -1, "financeExport must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /!\['csv','json','html'\]\.includes\(format\)/);
  assert.match(body, /INVALID_EXPORT_PERIOD/);
  assert.match(body, /const ledger=rows\.ledger\.filter/);
  assert.match(body, /financeSummaryFromRows\(\{payments,ledger\}/);
  assert.match(body, /if\(\/\^\[\\s\\u0000-\\u001f\]\*\[=\+@-\]\/\.test\(text\)\)/);
  assert.match(body, /join\('\\r\\n'\)/);
});

test("uncertain finance incidents default to human review and reject unsafe amount values", () => {
  const start = source.indexOf("async function financeProblemCreate(request,env) {");
  const end = source.indexOf("\nasync function financeProblemResolve", start);
  assert.notEqual(start, -1, "financeProblemCreate must exist");
  assert.notEqual(end, -1, "financeProblemCreate must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /String\(b\.severity\|\|'HIGH'\)/);
  assert.match(body, /\['PAYMENT_FAILED','EXPORT_FAILED','INVOICE_MISSING'\]\.includes\(issueType\)/);
  assert.doesNotMatch(body, /\['PAYMENT_FAILED','EXPORT_FAILED','INVOICE_MISSING','UNKNOWN'\]/);
  assert.match(body, /Number\.isSafeInteger\(amountCents\)/);
  assert.match(body, /INVALID_FINANCE_CASE_AMOUNT/);
});

test("finance dashboard removes provider identifiers and internal failure codes from non-manager responses", () => {
  const start = source.indexOf("async function financeDashboard(request,env) {");
  const end = source.indexOf("\nasync function financeExport", start);
  const body = source.slice(start, end);
  assert.match(body, /const privileged=\['GERANTE','ADMIN','FINANCE'\]/);
  assert.match(body, /provider_payment_id,provider_payout_id,reason/);
  assert.match(body, /provider_payout_id,failure_code/);
  assert.match(body, /payments,\s*payouts,/);
});

test("date-only export end bounds include the entire final calendar day", () => {
  const start = source.indexOf("async function financeExport(request,env) {");
  const end = source.indexOf("\nasync function financeEntryCreate", start);
  const body = source.slice(start, end);
  assert.match(body, /endDateOnly=!!end/);
  assert.match(body, /endDateOnly\?86400000:0/);
  assert.match(body, /endDateOnly\?timestamp<endMs:timestamp<=endMs/);
  assert.match(body, /rows\.payments\.filter\(x=>inPeriod\(x\.created_at\)\)/);
  assert.match(body, /rows\.ledger\.filter\(x=>inPeriod\(x\.created_at\)\)/);
});

test("finance export advertises only formats actually generated by the Worker", () => {
  const start = source.indexOf("async function financeExport(request,env) {");
  const end = source.indexOf("\nasync function financeEntryCreate", start);
  const body = source.slice(start, end);
  assert.match(body, /!\['csv','json','html'\]\.includes\(format\)/);
  assert.doesNotMatch(body, /format==='pdf'/);
  const dashboardStart = source.indexOf("async function financeDashboard(request,env) {");
  const dashboardEnd = source.indexOf("\nasync function financeExport", dashboardStart);
  assert.match(source.slice(dashboardStart, dashboardEnd), /exports:\['CSV','JSON','HTML'\]/);
});

test("finance reads reject malformed cents, directions and currency codes before calculating totals", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const body = source.slice(start, end);
  assert.match(body, /Number\.isSafeInteger\(Number\(value\)\)/);
  assert.match(body, /paymentMoneyFields\.some/);
  assert.match(body, /\['IN','OUT'\]\.includes/);
  assert.match(body, /FINANCE_DATA_INVALID/);
  assert.match(body, /row\.currency!=='EUR'/);
});

test("financial aggregate calculations detect integer-cent overflow", () => {
  const start = source.indexOf("function financeSummaryFromRows(rows,user) {");
  const end = source.indexOf("\nfunction financeProblemSolution", start);
  const body = source.slice(start, end);
  assert.match(body, /Number\.isSafeInteger\(next\)/);
  assert.match(body, /FINANCE_TOTAL_OVERFLOW/);
  assert.match(body, /const ledgerBalance = addCents/);
  assert.match(body, /const platformNet = addCents/);
});

test("finance export date filters reject impossible calendar dates", () => {
  const start = source.indexOf("async function financeExport(request,env) {");
  const end = source.indexOf("\nasync function financeEntryCreate", start);
  const body = source.slice(start, end);
  assert.match(body, /const validDate=value=>/);
  assert.match(body, /new Date\(\`\$\{match\[1\]\}T00:00:00Z\`\)\.toISOString\(\)\.slice\(0,10\)===match\[1\]/);
});

test("client and worker payment reads resolve ownership through their profile rows, never raw user-id equality", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const body = source.slice(start, end);
  assert.match(body, /JOIN intervenants finance_intervenant ON finance_intervenant\.id=p\.intervenant_id/);
  assert.match(body, /finance_intervenant\.user_id=\?/);
  assert.match(body, /JOIN clients finance_client ON finance_client\.id=p\.client_id/);
  assert.match(body, /finance_client\.user_id=\?/);
  assert.match(body, /where = '1=0'/);
  assert.doesNotMatch(body, /where = 'intervenant_id=\?'|where = 'client_id=\?'/);
});

test("payment ownership joins qualify all selected transaction columns to avoid ambiguous SQL", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const body = source.slice(start, end);
  assert.match(body, /SELECT p\.id,p\.mission_id,p\.client_id,p\.intervenant_id/);
  assert.match(body, /ORDER BY p\.created_at DESC/);
});


test("finance forecast does not derive revenue from local paid status without verified PSP evidence", () => {
  const start = source.indexOf("async function financeForecast(request, env) {");
  const end = source.indexOf("\nasync function copilotBriefing", start);
  assert.notEqual(start, -1, "financeForecast must exist");
  assert.notEqual(end, -1, "financeForecast must have a stable boundary");
  const body = source.slice(start, end);
  assert.match(body, /source_payment_status:'unverified_local_paid_status'/);
  assert.match(body, /reported_paid_90d_cents:Number\(reported\?\.gross\|\|0\)/);
  assert.match(body, /verified_settlement_transactions:0/);
  assert.match(body, /const revenue=0, commission=0, payout=0, provider=0, refunds=0/);
  assert.match(body, /confidence:0/);
});

test("finance forecast persistence is idempotent per BASE month and does not create random duplicate rows", () => {
  const start = source.indexOf("async function financeForecast(request, env) {");
  const end = source.indexOf("\nasync function copilotBriefing", start);
  const body = source.slice(start, end);
  assert.match(body, /const forecastId=\`finance-forecast:BASE:\$\{key\}\`/);
  assert.match(body, /ON CONFLICT\(id\) DO UPDATE SET/);
  assert.doesNotMatch(body, /bind\(crypto\.randomUUID\(\),key,'BASE'/);
});

test("finance forecast month count is finite and bounded", () => {
  const start = source.indexOf("async function financeForecast(request, env) {");
  const end = source.indexOf("\nasync function copilotBriefing", start);
  const body = source.slice(start, end);
  assert.match(body, /Number\.isFinite\(requestedMonths\)/);
  assert.match(body, /Math\.max\(1,Math\.min\(12,Math\.trunc\(requestedMonths\)\)\)/);
});


test("finance forecast does not calculate margin from unverified local payment statuses", () => {
  const start = source.indexOf("async function financeForecast(request, env) {");
  const end = source.indexOf("\nasync function copilotBriefing", start);
  const body = source.slice(start, end);
  assert.match(body, /const margin=0/);
  assert.match(body, /const revenue=0, commission=0, payout=0, provider=0, refunds=0/);
  assert.match(body, /awaiting_verified_psp_settlement_evidence/);
});


test("legacy finance summary keeps local paid status outside recognized revenue without verified PSP evidence", () => {
  const start = source.indexOf("async function financeSummary(request, env) {");
  const end = source.indexOf("\nasync function complaintCreate", start);
  const body = source.slice(start, end);
  assert.match(body, /gross_cents:0,commission_cents:0,provider_fee_cents:0,refund_cents:0,intervenant_cents:0/);
  assert.match(body, /reported_paid_cents:Number\(reported\?\.gross\|\|0\)/);
  assert.match(body, /verified_settlement_transactions:0/);
  assert.match(body, /ledger_source:'manual_accounting_ledger'/);
  assert.match(body, /'pending','processing','held','disputed'/);
});

test("legacy finance summary fails closed when dispute data cannot be read", () => {
  const start = source.indexOf("async function financeSummary(request, env) {");
  const end = source.indexOf("\nasync function complaintCreate", start);
  const body = source.slice(start, end);
  assert.ok(body.includes("FROM payment_disputes WHERE lower(status) IN"));
  assert.ok(!body.includes(".catch("));
});


test("finance dashboard and export do not recognize paid status without server-owned verified settlement evidence", () => {
  const start = source.indexOf("function financeSummaryFromRows(rows,user) {");
  const end = source.indexOf("\nfunction financeProblemSolution", start);
  const body = source.slice(start, end);
  assert.match(body, /rows\.verifiedSettlements\|\|\[\]/);
  assert.match(body, /reportedPaid=addCents\(reportedPaid,x\.gross_cents\)/);
  assert.match(body, /unverified_paid_transactions:unverifiedPaidCount/);
  assert.match(body, /verified_settlement_transactions:count/);
  assert.match(body, /if\(status!=='paid'\) throw new Error\('FINANCE_SETTLEMENT_STATUS_MISMATCH'\)/);
  assert.match(body, /\['pending','processing','held','disputed'\]/);
  assert.doesNotMatch(body, /if\(String\(x\.status\|\|'\'\)\.toLowerCase\(\)==='failed'\) continue/);
});

test("finance dashboard and exports fail closed when no verified settlement set is supplied", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const readBody = source.slice(start, end);
  assert.doesNotMatch(readBody, /verifiedSettlements\s*:/);
  const summaryStart = source.indexOf("function financeSummaryFromRows(rows,user) {");
  const summaryEnd = source.indexOf("\nfunction financeProblemSolution", summaryStart);
  const summaryBody = source.slice(summaryStart, summaryEnd);
  assert.match(summaryBody, /const verifiedIds=new Set\(\(rows\.verifiedSettlements\|\|\[\]\)/);
  assert.match(summaryBody, /gross_cents:gross/);
});

test("EUR-only finance model rejects non-EUR payment, ledger and payout rows instead of mixing currency cents", () => {
  const start = source.indexOf("async function financeRowsForUser(env, user) {");
  const end = source.indexOf("\nfunction financeSummaryFromRows", start);
  const body = source.slice(start, end);
  assert.match(body, /row\.currency!=='EUR'/);
  assert.match(body, /FINANCE_DATA_INVALID/);
  const legacyStart = source.indexOf("async function financeSummary(request, env) {");
  const legacyEnd = source.indexOf("\nasync function complaintCreate", legacyStart);
  const legacy = source.slice(legacyStart, legacyEnd);
  assert.match(legacy, /invalid_currency_count/);
  assert.match(legacy, /FINANCE_CURRENCY_NOT_SUPPORTED/);
});

test("manual finance entries cannot be tagged with a non-EUR currency when amounts are supplied as EUR", () => {
  const start = source.indexOf("async function financeEntryCreate(request,env) {");
  const end = source.indexOf("\nasync function financeProblemCreate", start);
  const body = source.slice(start, end);
  assert.match(body, /const currency=String\(clean\(b\.currency\)\|\|'EUR'\)\.toUpperCase\(\)/);
  assert.match(body, /currency!=='EUR'/);
  assert.match(body, /amount,currency,/);
});


test("finance append-only triggers are migration-owned and never created by Worker runtime schema helpers", () => {
  const start = source.indexOf("async function ensureFinanceWorkspaceSchema(env) {");
  const end = source.indexOf("\\nfunction financeRoleAllowed", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const body = source.slice(start, end);
  assert.doesNotMatch(body, /CREATE\\s+TRIGGER/i);
  assert.match(body, /CREATE TABLE IF NOT EXISTS finance_workspace_entries/);
});
