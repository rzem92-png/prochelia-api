import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paymentsConfigured } from "../src/index.js";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

function handler(name) {
  const start = source.indexOf("async function " + name + "(");
  assert.ok(start >= 0, "missing payment handler " + name);
  const end = source.indexOf("\nasync function ", start + 1);
  return source.slice(start, end < 0 ? source.length : end);
}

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


test("payment handlers fail closed before schema readiness, D1 access or webhook body processing", () => {
  for (const name of ["paymentOnboard", "paymentStatus", "createMissionPayment", "payoutRequest", "openPaymentDispute", "paymentWebhook"]) {
    const body = handler(name);
    const guard = body.indexOf("if (!paymentsConfigured(env)) return paymentProviderDisabledResponse();");
    assert.ok(guard >= 0, name + " must fail closed while no reviewed PSP adapter exists");
    for (const needle of ["paymentSchemaReady(env.DB)", "env.DB.prepare", "env.DB.batch", "request.text()"]) {
      const first = body.indexOf(needle);
      if (first >= 0) assert.ok(guard < first, name + " must reject before " + needle);
    }
  }
  assert.match(source, /function paymentProviderDisabledResponse\(\)[\s\S]*?payments_enabled:false[\s\S]*?read_enabled:false[\s\S]*?write_enabled:false[\s\S]*?\},503\)/);
});

test("all payment capability paths are blocked before dispatch and any D1 access", () => {
  const start = source.indexOf("const blockedPaymentMethods");
  const end = source.indexOf("const blockedOperationalMethods", start);
  assert.ok(start >= 0 && end > start, "payment hard-stop map must precede operational dispatch");
  const block = source.slice(start, end);
  const routes = {
    "/api/payments/onboard": "POST",
    "/api/payments/status": "GET",
    "/api/payments/mission/create": "POST",
    "/api/payments/mission/finalize": "POST",
    "/api/payments/payout": "POST",
    "/api/payments/webhook": "POST",
    "/api/payments/dispute": "POST",
    "/api/payments/dispute/resolve": "POST"
  };
  for (const [path, method] of Object.entries(routes)) {
    assert.match(block, new RegExp("'" + path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "':\\['" + method + "'\\]"));
  }
  assert.match(block, /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  assert.match(block, /payments_enabled:false/);
  assert.match(block, /read_enabled:false/);
  assert.match(block, /write_enabled:false/);
  const gate = source.indexOf("if(Object.hasOwn(blockedPaymentMethods,supportContainmentPath))");
  const downstream = source.indexOf("return __procheliaProductionSafetyHandle(request,env)");
  assert.ok(gate >= 0 && downstream > gate, "payment hard-stop must precede downstream request dispatch");
});

test("API info does not advertise unregistered payment handlers and explicitly reports NO_GO", () => {
  const infoStart = source.indexOf("if (url.pathname === '/api/info'");
  const infoEnd = source.indexOf("return json({ ok: false, error: 'NOT_FOUND'", infoStart);
  assert.ok(infoStart >= 0 && infoEnd > infoStart);
  const infoBlock = source.slice(infoStart, infoEnd);
  const routesMatch = infoBlock.match(/routes:\\s*\\[([\\s\\S]*?)\\]/);
  assert.ok(routesMatch);
  const advertised = [...routesMatch[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  assert.equal(advertised.some(path => path.startsWith("/api/payments/")), false);
  assert.match(infoBlock, /payments:\\s*\\{[^}]*available:\\s*false/);
  assert.match(infoBlock, /routes_registered:\\s*false/);
  assert.match(infoBlock, /sandbox_e2e:\\s*'NOT_VERIFIED'/);
  assert.match(infoBlock, /live_enabled:\\s*false/);
  assert.match(infoBlock, /release_gate:\\s*'NO_GO'/);

  const baseStart = source.indexOf("async function handleBase(request, env) {");
  const baseEnd = source.indexOf("\\n}\\n\\n\\n/*", baseStart);
  assert.ok(baseStart >= 0 && baseEnd > baseStart);
  const dispatcher = source.slice(baseStart, baseEnd);
  const dispatched = [...dispatcher.matchAll(/if\\s*\\(\\s*url\\.pathname\\s*===\\s*'([^']+)'\\s*\\)/g)].map(match => match[1]);
  assert.deepEqual([...advertised].sort(), [...dispatched].sort());
});
