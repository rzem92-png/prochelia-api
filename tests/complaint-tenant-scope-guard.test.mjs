import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("async function complaintCreate(request, env) {");
const end = source.indexOf("\nasync function setPhase(", start);
const route = source.slice(start, end);

test("complaints fail closed before any write for actors without verified tenant scope", () => {
  assert.ok(start >= 0, "complaintCreate route must exist");
  assert.ok(end > start, "complaintCreate route boundary must exist");
  const auth = route.indexOf("requireAuthRole(request,env,['gerante','client','entreprise'])");
  const guard = route.indexOf("if (!canCreateOperationalCase(gate.auth.user.role))");
  const insert = route.indexOf("INSERT INTO complaints");
  assert.ok(auth >= 0, "route must authenticate an allowed actor first");
  assert.ok(guard > auth, "tenant-scope guard must follow authentication");
  assert.ok(insert > guard, "complaint write must occur only after tenant-scope guard");
  assert.match(route, /error:'TENANT_SCOPE_REQUIRED'/);
  assert.match(route, /write_enabled:false/);
});

test("complaint route retains an explicit fail-closed response until tenant-aware workflow exists", () => {
  assert.match(route, /La création de réclamations pour les organisations reste suspendue/);
  assert.match(route, /},503,\{'cache-control':'no-store'\}\)/);
});

const qualityStart = source.indexOf("async function qualityCreate(request, env) {");
const qualityEnd = source.indexOf("\nasync function capacityDashboard(", qualityStart);
const qualityRoute = source.slice(qualityStart, qualityEnd);

test("quality events fail closed before writes until mission and participant tenant ownership is verified", () => {
  assert.ok(qualityStart >= 0, "qualityCreate route must exist");
  assert.ok(qualityEnd > qualityStart, "qualityCreate route boundary must exist");
  const auth = qualityRoute.indexOf("requireAuthRole(request,env,['gerante','client','entreprise'])");
  const guard = qualityRoute.indexOf("if (!canCreateOperationalCase(gate.auth.user.role))");
  const insert = qualityRoute.indexOf("INSERT INTO quality_events");
  assert.ok(auth >= 0, "route must authenticate an allowed actor first");
  assert.ok(guard > auth, "tenant-scope guard must follow authentication");
  assert.ok(insert > guard, "quality event write must occur only after tenant-scope guard");
  assert.match(qualityRoute, /error:'TENANT_SCOPE_REQUIRED'/);
  assert.match(qualityRoute, /write_enabled:false/);
});

function getFunction(name) {
  const start = source.indexOf(`async function ${name}(`);
  if (start < 0) return "";
  const end = source.indexOf("\\nasync function ", start + 10);
  return source.slice(start, end < 0 ? source.length : end);
}

test("payment onboarding refuses before schema or writes when the PSP adapter is absent", () => {
  const route = getFunction("paymentOnboard");
  const guard = route.indexOf("if (!paymentsConfigured(env))");
  assert.ok(guard >= 0);
  assert.ok(route.indexOf("await ensurePaymentSchema(env)") > guard);
  assert.ok(route.indexOf("INSERT INTO payment_accounts") > guard);
  assert.match(route, /PAYMENT_ADAPTER_NOT_IMPLEMENTED/);
});

test("mission charge intent refuses before transaction creation when the PSP adapter is absent", () => {
  const route = getFunction("createMissionPayment");
  const guard = route.indexOf("if (!paymentsConfigured(env))");
  assert.ok(guard >= 0);
  assert.ok(route.indexOf("await ensurePaymentSchema(env)") > guard);
  assert.ok(route.indexOf("INSERT INTO payment_transactions") > guard);
  assert.match(route, /PAYMENT_ADAPTER_NOT_IMPLEMENTED/);
});

test("payout requests refuse before wallet reservation when the PSP adapter is absent", () => {
  const route = getFunction("payoutRequest");
  const guard = route.indexOf("if (!paymentsConfigured(env))");
  assert.ok(guard >= 0);
  assert.ok(route.indexOf("await ensurePaymentSchema(env)") > guard);
  assert.ok(route.indexOf("reservePayoutAtomically") > guard);
  assert.match(route, /PAYMENT_ADAPTER_NOT_IMPLEMENTED/);
});

test("webhook events are not persisted until a reviewed PSP adapter exists", () => {
  const route = getFunction("paymentWebhook");
  const guard = route.indexOf("if (!paymentsConfigured(env))");
  assert.ok(guard >= 0);
  assert.ok(route.indexOf("ensurePaymentSchema(env)") > guard);
  assert.ok(route.indexOf("INSERT OR IGNORE INTO payment_webhook_events") > guard);
  assert.match(route, /PAYMENT_ADAPTER_NOT_IMPLEMENTED/);
});

test("real money movement remains globally disabled until the PSP adapter is implemented", () => {
  const start = source.indexOf("export function paymentsConfigured(env)");
  const end = source.indexOf("\\nasync function paymentOnboard(", start);
  const contract = source.slice(start, end);
  assert.match(contract, /return false;/);
});
