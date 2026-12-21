import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

function bodyOf(name, nextName) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(`async function ${nextName}(`, start + 1);
  assert.ok(start >= 0, `missing function ${name}`);
  assert.ok(end > start, `missing boundary after ${name}`);
  return source.slice(start, end);
}

test("strategic dispatcher never creates schema before selecting an authenticated handler", () => {
  const dispatcher = bodyOf("handleStrategic", "ensureOperationalSchema");
  assert.doesNotMatch(dispatcher, /ensureStrategicSchema\s*\(/);
  for (const route of [
    "'/api/strategic/promotions/recommend'",
    "'/api/strategic/promotions'",
    "'/api/strategic/promotions/activate'",
    "'/api/strategic/dashboard'"
  ]) assert.ok(dispatcher.includes(route), "missing strategic route " + route);
});

test("every strategic route handler authenticates before schema creation", () => {
  const handlers = [
    ["recommendPromotions", "createPromotion"],
    ["createPromotion", "promotionList"],
    ["promotionList", "activatePromotion"],
    ["activatePromotion", "strategicDashboard"],
    ["strategicDashboard", "handleStrategic"]
  ];
  for (const [name, next] of handlers) {
    const body = bodyOf(name, next);
    const auth = body.indexOf("requireAuthRole(");
    const schema = body.indexOf("ensureStrategicSchema(env)");
    assert.ok(auth >= 0, name + " must authenticate");
    assert.ok(schema > auth, name + " must create schema only after authorization");
  }
});
