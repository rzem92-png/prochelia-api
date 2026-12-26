import test from "node:test";
import assert from "node:assert/strict";
import worker, { paymentsConfigured } from "../src/index.js";

test("provider name and webhook secret alone never enable payments", () => {
  assert.equal(paymentsConfigured({
    PAYMENT_PROVIDER: "stripe",
    PAYMENT_WEBHOOK_SECRET: "configured-test-secret"
  }), false);
});

test("payments remain disabled when configuration is absent or partial", () => {
  assert.equal(paymentsConfigured({}), false);
  assert.equal(paymentsConfigured({ PAYMENT_PROVIDER: "stripe" }), false);
  assert.equal(paymentsConfigured({ PAYMENT_WEBHOOK_SECRET: "configured-test-secret" }), false);
});

test("payout request is rejected after authentication but before payment D1 access or reservation while PSP is disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function payoutRequest(request, env)");
  const end = source.indexOf("function constantTimeStringEqual", start);
  assert.notEqual(start, -1);
  assert.ok(end > start);
  const payoutRoute = source.slice(start, end);
  const auth = payoutRoute.indexOf("await getSessionUser(request, env)");
  const gate = payoutRoute.indexOf("if (!paymentsConfigured(env))");
  assert.ok(auth >= 0 && gate > auth, "authenticate before evaluating the PSP hard-stop");
  const afterGate = payoutRoute.slice(gate);
  assert.ok(afterGate.indexOf("await ensurePaymentSchema(env)") > 0, "PSP hard-stop must precede payment schema access");
  for (const marker of [
    "FROM payout_requests",
    "FROM payment_accounts",
    "FROM wallets",
    "reservePayoutAtomically("
  ]) {
    assert.ok(afterGate.indexOf(marker) > 0, `expected ${marker} to remain behind the PSP hard-stop`);
  }
  assert.match(afterGate.slice(0, afterGate.indexOf("await ensurePaymentSchema(env)")), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(afterGate.slice(0, afterGate.indexOf("await ensurePaymentSchema(env)")), /write_enabled:false/);
});


test("outer payout preflight authenticates and blocks disabled PSP before global D1 rate-limit writes", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const wrapper = source.slice(source.lastIndexOf("handle = async function(request,env)"));
  const payoutPreflight = wrapper.indexOf("preflightPath === '/api/payments/payout'");
  const auth = wrapper.indexOf("await getSessionUser(request,env)", payoutPreflight);
  const gate = wrapper.indexOf("if (!paymentsConfigured(env))", auth);
  const rateLimit = wrapper.indexOf("const rate=await productionRateLimit(request,env)");
  assert.ok(payoutPreflight >= 0, "payout-specific preflight must exist");
  assert.ok(auth > payoutPreflight, "authenticate payout request before PSP decision");
  assert.ok(gate > auth, "PSP hard-stop must follow authentication");
  assert.ok(rateLimit > gate, "PSP hard-stop must run before global rate limiter D1 writes");
  assert.match(wrapper.slice(gate, rateLimit), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(wrapper.slice(gate, rateLimit), /write_enabled:false/);
});


test("payment endpoints are explicitly dispatched to their handlers", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function handleV139(request, env)");
  const end = source.indexOf("PROCHÉLIA V14.0.0", start);
  const dispatcher = source.slice(start, end);
  for (const [path,method,handler] of [
    ["/api/payments/onboard","POST","paymentOnboard"],
    ["/api/payments/status","GET","paymentStatus"],
    ["/api/payments/mission/create","POST","createMissionPayment"],
    ["/api/payments/mission/finalize","POST","finalizeMissionPayment"],
    ["/api/payments/payout","POST","payoutRequest"],
    ["/api/payments/webhook","POST","paymentWebhook"],
    ["/api/payments/dispute","POST","openPaymentDispute"],
    ["/api/payments/dispute/resolve","POST","paymentAdminResolve"]
  ]) assert.ok(dispatcher.includes(`url.pathname==='${path}'&&request.method==='${method}')return ${handler}(request,env)`), `missing dispatch ${method} ${path}`);
});

test("onboarding and mission payment creation stop before D1 while PSP is disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  for (const [name,next] of [["paymentOnboard","paymentStatus"],["createMissionPayment","finalizeMissionPayment"]]) {
    const start=source.indexOf(`async function ${name}(request, env)`);
    const end=source.indexOf(`async function ${next}(request, env)`,start+1);
    assert.ok(start>=0&&end>start,`missing handler ${name}`);
    const body=source.slice(start,end);
    const auth=body.search(/getSessionUser\(request,\s*env\)/);
    const gate=body.indexOf("paymentsConfigured(env)");
    const schema=body.indexOf("ensurePaymentSchema(env)");
    assert.ok(auth>=0&&gate>auth,`${name} must authenticate before PSP hard-stop`);
    assert.ok(schema===-1||schema>gate,`${name} must stop before payment schema D1 access`);
    assert.match(body.slice(gate,schema===-1?undefined:schema),/PAYMENT_PROVIDER_NOT_CONFIGURED/);
  }
});

test("payment status is read-only and does not create wallet or schema while PSP is disabled", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start=source.indexOf("async function paymentStatus(request, env)");
  const end=source.indexOf("async function createMissionPayment(request, env)",start+1);
  const body=source.slice(start,end);
  const gate=body.indexOf("paymentsConfigured(env)");
  const schema=body.indexOf("ensurePaymentSchema(env)");
  assert.ok(gate>=0);
  assert.ok(schema>gate);
  assert.match(body.slice(gate,schema),/payments_configured:false/);
  assert.doesNotMatch(body.slice(0,schema),/INSERT INTO wallets/);
});


function paymentRouteFixture(role = "intervenant") {
  const calls = [];
  const DB = {
    prepare(sql) {
      const entry = { sql, values: [] };
      const statement = {
        bind(...values) { entry.values = values; return statement; },
        async first() {
          calls.push({ ...entry, operation: "first" });
          if (sql.includes("FROM sessions s")) {
            return {
              id: role.toLowerCase() + "-1",
              role,
              email: role.toLowerCase() + "@example.test",
              first_name: "Test",
              last_name: "User",
              phone: null,
              status: "active",
              created_at: "2026-01-01 00:00:00",
              updated_at: "2026-01-01 00:00:00",
              session_id: "session-1"
            };
          }
          return null;
        },
        async run() {
          calls.push({ ...entry, operation: "run" });
          return { success: true, meta: { changes: 1 } };
        },
        async all() {
          calls.push({ ...entry, operation: "all" });
          return { results: [] };
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ operation: "batch", statements });
      return statements.map(() => ({ success: true, meta: { changes: 1 } }));
    }
  };
  return { env: { DB, CORS_ORIGIN: "https://api.example.test" }, calls };
}

test("GET payment status reaches its handler and stays read-only while PSP is disabled", async () => {
  const fx = paymentRouteFixture("intervenant");
  const response = await worker.fetch(new Request("https://api.example.test/api/payments/status", {
    headers: { cookie: "prochelia_session=valid-session-token" }
  }), fx.env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.payments_configured, false);
  assert.equal(body.next, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  assert.equal(body.wallet, null);
  assert.equal(fx.calls.length, 1, "only authenticated session lookup is allowed");
  assert.match(fx.calls[0].sql, /FROM sessions s/);
});

test("POST payment onboarding is routed but fails closed before payment D1 writes", async () => {
  const fx = paymentRouteFixture("intervenant");
  const response = await worker.fetch(new Request("https://api.example.test/api/payments/onboard", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      origin: "https://api.example.test",
      "content-type": "application/json"
    },
    body: JSON.stringify({ provider_account_id: "test-account" })
  }), fx.env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  assert.equal(body.write_enabled, false);
  assert.ok(fx.calls.some(call => call.operation === "first" && /FROM sessions s/.test(call.sql)));
  assert.equal(fx.calls.some(call => /payment_accounts|payment_transactions|payout_requests|payment_audit|INSERT INTO wallets/.test(call.sql)), false);
});

test("POST mission payment creation is routed but fails closed before payment D1 writes", async () => {
  const fx = paymentRouteFixture("gerante");
  const response = await worker.fetch(new Request("https://api.example.test/api/payments/mission/create", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      origin: "https://api.example.test",
      "content-type": "application/json"
    },
    body: JSON.stringify({ mission_id: "m-1", client_id: "c-1", intervenant_id: "i-1", gross_eur: 100, commission_eur: 15 })
  }), fx.env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  assert.equal(body.write_enabled, false);
  assert.ok(fx.calls.some(call => call.operation === "first" && /FROM sessions s/.test(call.sql)));
  assert.equal(fx.calls.some(call => /payment_accounts|payment_transactions|payout_requests|payment_audit/.test(call.sql)), false);
});


test("global rate limiter uses the available SHA-256 helper before payment routes", async () => {
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf("async function productionSubjectHash(request, route)");
  const end = source.indexOf("async function productionRateLimit(request,env)", start + 1);
  assert.ok(start >= 0 && end > start);
  const helper = source.slice(start, end);
  assert.match(helper, /sha256Base64url\(/);
  assert.doesNotMatch(helper, /sha256Hex\(/);
});


test("POST payout is rejected by the outer preflight before rate-limit or payment D1 writes", async () => {
  const fx = paymentRouteFixture("intervenant");
  const response = await worker.fetch(new Request("https://api.example.test/api/payments/payout", {
    method: "POST",
    headers: {
      cookie: "prochelia_session=valid-session-token",
      "content-type": "application/json"
    },
    body: JSON.stringify({ amount_eur: 25, mode: "standard", idempotency_key: "test-payout-1" })
  }), fx.env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  assert.equal(body.write_enabled, false);
  assert.equal(fx.calls.length, 1, "only authenticated session lookup is allowed before payout hard-stop");
  assert.match(fx.calls[0].sql, /FROM sessions s/);
});

test("POST webhook is routed and rejects an invalid signature before payment schema writes", async () => {
  const fx = paymentRouteFixture("intervenant");
  const response = await worker.fetch(new Request("https://api.example.test/api/payments/webhook", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "evt-invalid", type: "payment_succeeded", data: {} })
  }), fx.env);
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.error, "INVALID_WEBHOOK_SIGNATURE");
  assert.equal(fx.calls.some(call => /CREATE TABLE IF NOT EXISTS payment_webhook_events|INSERT INTO payment_webhook_events|CREATE TABLE IF NOT EXISTS payment_accounts/.test(call.sql)), false);
});
