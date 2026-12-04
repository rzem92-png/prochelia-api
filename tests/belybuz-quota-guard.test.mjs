import test from "node:test";
import assert from "node:assert/strict";
import { evaluateQuota } from "../src/belybuz/orbit/quota-guard.js";

const quotaFixture = (overrides = {}) => ({
  estimate: { costMinor: 100, units: 2, durationSeconds: 30, currency: "EUR", ...(overrides.estimate || {}) },
  limits: { maxCostMinor: 500, maxUnits: 10, maxDurationSeconds: 120, currency: "EUR", ...(overrides.limits || {}) },
  usage: { costMinor: 400, units: 8, durationSeconds: 90, ...(overrides.usage || {}) },
});

test("quota preflight allows exact caps without rounding", () => {
  const result = evaluateQuota(quotaFixture());
  assert.equal(result.outcome, "allowed");
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.totals, { costMinor: 500, units: 10, durationSeconds: 120 });
  assert.deepEqual(result.remaining, { costMinor: 0, units: 0, durationSeconds: 0 });
});

test("quota preflight blocks every exceeded dimension with explicit reasons", () => {
  const result = evaluateQuota(quotaFixture({ estimate: { costMinor: 101, units: 3, durationSeconds: 31 } }));
  assert.equal(result.outcome, "blocked");
  assert.deepEqual(result.reasons, ["COST_CAP_EXCEEDED", "UNIT_CAP_EXCEEDED", "DURATION_CAP_EXCEEDED"]);
  assert.deepEqual(result.remaining, { costMinor: -1, units: -1, durationSeconds: -1 });
});

test("quota preflight rejects currency mismatch and invalid numeric inputs", () => {
  assert.deepEqual(evaluateQuota(quotaFixture({ estimate: { currency: "USD" } })), { outcome: "invalid", errors: ["CURRENCY_MISMATCH"] });
  assert.equal(evaluateQuota(quotaFixture({ estimate: { costMinor: -1 } })).outcome, "invalid");
  assert.equal(evaluateQuota(quotaFixture({ usage: { units: 1.5 } })).outcome, "invalid");
  assert.equal(evaluateQuota(quotaFixture({ limits: { maxUnits: Number.MAX_SAFE_INTEGER + 1 } })).outcome, "invalid");
});

test("quota preflight rejects unknown keys and inherited shapes", () => {
  const extra = quotaFixture();
  extra.estimate.extra = "ignored?";
  assert.equal(evaluateQuota(extra).outcome, "invalid");
  const inherited = Object.create({ estimate: extra.estimate, limits: extra.limits, usage: extra.usage });
  assert.equal(evaluateQuota(inherited).outcome, "invalid");
});

test("quota preflight rejects arithmetic overflow", () => {
  const result = evaluateQuota(quotaFixture({
    estimate: { costMinor: Number.MAX_SAFE_INTEGER },
    usage: { costMinor: 1 },
    limits: { maxCostMinor: Number.MAX_SAFE_INTEGER },
  }));
  assert.deepEqual(result, { outcome: "invalid", errors: ["TOTAL_OVERFLOW"] });
});

test("quota preflight fails closed on accessor properties and hostile proxies", () => {
  const estimate = { units: 1, durationSeconds: 1, currency: "EUR" };
  Object.defineProperty(estimate, "costMinor", { enumerable: true, get() { throw new Error("blocked"); } });
  assert.deepEqual(evaluateQuota({ estimate, limits: quotaFixture().limits, usage: quotaFixture().usage }), { outcome: "invalid", errors: ["INVALID_ESTIMATE_SHAPE"] });
  const hostile = new Proxy(quotaFixture(), { ownKeys() { throw new Error("blocked"); } });
  assert.deepEqual(evaluateQuota(hostile), { outcome: "invalid", errors: ["INVALID_INPUT_SHAPE"] });
});
