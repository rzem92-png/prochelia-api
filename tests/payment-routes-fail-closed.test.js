import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("payment API root and subroutes fail closed before dispatcher side effects", () => {
  const start = source.indexOf("async function handleBase(request, env)");
  assert.notEqual(start, -1, "canonical dispatcher must exist");
  const end = source.indexOf("async function handleConsolidated", start);
  const dispatcher = source.slice(start, end > start ? end : start + 18000);
  assert.match(dispatcher, /url\.pathname === '\/api\/payments' \|\| url\.pathname\.startsWith\('\/api\/payments\/'\)/);
  assert.match(dispatcher, /PAYMENT_API_NOT_CONFIGURED[\s\S]{0,160}enabled:false[\s\S]{0,100}write_enabled:false/);
  const guardPos = dispatcher.indexOf("PAYMENT_API_NOT_CONFIGURED");
  const healthPos = dispatcher.indexOf("url.pathname === '/api/health'");
  assert.ok(guardPos >= 0 && healthPos > guardPos, "payment fail-closed guard must precede health and route processing");
});

test("/api/info does not advertise payment endpoints as available", () => {
  const infoStart = source.indexOf("if (url.pathname === '/api/info')");
  assert.notEqual(infoStart, -1, "info route must exist");
  const infoEnd = source.indexOf("if (url.pathname === '/api/readiness'", infoStart);
  const info = source.slice(infoStart, infoEnd > infoStart ? infoEnd : infoStart + 5000);
  assert.doesNotMatch(info, /\/api\/payments\/(onboard|status|mission\/create|mission\/finalize|payout|webhook|dispute)/);
  assert.match(info, /disabled_features: \{ payments: \{ enabled: false, reason: 'PAYMENT_API_NOT_CONFIGURED', write_enabled: false \} \}/);
});

test("pricingQuote is authentication-gated and contains no legacy quote calculation or persistence", () => {
  const start = source.indexOf("async function pricingQuote(request, env)");
  assert.notEqual(start, -1, "pricingQuote handler must exist");
  const end = source.indexOf("\nasync function financeSummary", start);
  assert.notEqual(end, -1, "pricingQuote boundary must be identifiable");
  const handler = source.slice(start, end);
  assert.match(handler, /requireAuthRole\(request,env,\['gerante','client','entreprise','intervenant'\]\)/);
  assert.match(handler, /PRICING_POLICY_NOT_READY/);
  assert.match(handler, /write_enabled:false/);
  assert.doesNotMatch(handler, /readJson\(request\)|pricing_quotes|financeStrategicQuote|INSERT|UPDATE/);
});
