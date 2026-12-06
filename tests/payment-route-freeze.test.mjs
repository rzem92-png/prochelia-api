import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

test("all payment API paths fail closed until PSP E2E is verified", () => {
  const start = source.indexOf("async function handleBase(");
  const end = source.indexOf("async function handleConsolidated(", start);
  assert.notEqual(start, -1, "handleBase must exist");
  assert.notEqual(end, -1, "handleConsolidated boundary must exist");
  const router = source.slice(start, end);
  const guard = router.indexOf("url.pathname === '/api/payments' || url.pathname.startsWith('/api/payments/')");
  assert.ok(guard >= 0, "payment prefix guard must exist in the base router");
  assert.match(router.slice(guard, guard + 500), /PAYMENT_ROUTES_DISABLED/);
  assert.match(router.slice(guard, guard + 500), /PSP_E2E_NOT_VERIFIED/);
  assert.match(router.slice(guard, guard + 500), /write_enabled:false/);
  assert.match(router.slice(guard, guard + 500), /},503\)/);
});

test("API discovery does not advertise disabled payment routes as available", () => {
  const infoStart = source.indexOf("if (url.pathname === '/api/info')");
  const infoEnd = source.indexOf("return json({ ok: false, error: 'NOT_FOUND'", infoStart);
  assert.notEqual(infoStart, -1);
  assert.notEqual(infoEnd, -1);
  const info = source.slice(infoStart, infoEnd);
  assert.match(info, /payment_routes_enabled: false/);
  assert.doesNotMatch(info, /'\/api\/payments\//);
});

test("payment handler implementations are not accidentally wired around the explicit route gate", () => {
  for (const name of ["paymentOnboard", "paymentStatus", "createMissionPayment", "finalizeMissionPayment", "payoutRequest", "paymentWebhook", "openPaymentDispute", "paymentAdminResolve"]) {
    const declarations = [...source.matchAll(new RegExp(`(?:async )?function ${name}\\(`, "g"))].length;
    assert.equal(declarations, 1, `${name} should remain a declaration only until its PSP/tenant flow is reviewed`);
  }
});
