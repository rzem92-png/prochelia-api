import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

test("strategic promotion routes authenticate before any strategic schema creation", () => {
  const dispatcherStart = source.indexOf("async function handleStrategic(request, env)");
  const dispatcherEnd = source.indexOf("\n}\n", dispatcherStart);
  assert.ok(dispatcherStart >= 0 && dispatcherEnd > dispatcherStart);
  const dispatcher = source.slice(dispatcherStart, dispatcherEnd);
  assert.doesNotMatch(dispatcher, /ensureStrategicSchema/,
    "dispatcher must not create D1 schema before route-specific authentication");

  for (const [name, next, authExpression] of [
    ["recommendPromotions", "createPromotion", "requireAuthRole(request, env, ['gerante'])"],
    ["createPromotion", "promotionList", "requireAuthRole(request, env, ['gerante'])"],
    ["promotionList", "activatePromotion", "requireAuthRole(request, env, ['gerante','entreprise','client'])"],
    ["activatePromotion", "strategicDashboard", "requireAuthRole(request, env, ['gerante'])"],
    ["strategicDashboard", "handleStrategic", "requireAuthRole(request, env, ['gerante'])"]
  ]) {
    const start = source.indexOf("async function " + name + "(");
    const end = source.indexOf("async function " + next + "(", start);
    assert.ok(start >= 0 && end > start, "expected function " + name);
    const body = source.slice(start, end);
    const auth = body.indexOf(authExpression);
    const schema = body.indexOf("ensureStrategicSchema(env)");
    assert.ok(auth >= 0, name + " must authenticate");
    assert.ok(schema > auth, name + " must create/access schema only after authentication");
  }
});

test("strategic recommendations retain the frontend contract fields", () => {
  const start = source.indexOf("async function recommendPromotions(request, env)");
  const end = source.indexOf("async function createPromotion(request, env)", start);
  const body = source.slice(start, end);
  for (const field of ["recommendations: proposals", "discount_percent", "proposed_price_cents", "expected_margin_cents", "rationale"]) {
    assert.ok(body.includes(field), "missing recommendation contract field " + field);
  }
});
