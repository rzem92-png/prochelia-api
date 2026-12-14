import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMarketReadiness, REQUIRED_MARKET_GATES } from "../src/belybuz/market-readiness.js";

const NOW = new Date("2026-12-07T18:00:00.000Z");
const readyMarket = () => ({
  countryCode: "FR",
  status: "ACTIVE",
  capabilities: {
    publicAccess: true,
    providerRegistration: true,
    paymentAcceptance: true,
    providerPayout: true
  },
  gates: Object.fromEntries(REQUIRED_MARKET_GATES.map((gate) => [gate, true])),
  approval: {
    approvedBy: "compliance-reviewer",
    approvedAt: "2026-12-07T17:00:00.000Z",
    reviewDueAt: "2027-01-07T00:00:00.000Z"
  }
});

test("market activation requires every gate and an unexpired explicit approval", () => {
  const result = evaluateMarketReadiness(readyMarket(), NOW);
  assert.equal(result.paidTransactionsEnabled, true);
  assert.equal(result.paymentAcceptanceEnabled, true);
  assert.equal(result.providerPayoutEnabled, true);
  assert.deepEqual(result.missingGates, []);
});

test("missing or false compliance evidence fails closed", () => {
  const market = readyMarket();
  market.gates.payoutEndToEnd = false;
  const result = evaluateMarketReadiness(market, NOW);
  assert.equal(result.paidTransactionsEnabled, false);
  assert.equal(result.paymentAcceptanceEnabled, false);
  assert.equal(result.providerPayoutEnabled, false);
  assert.deepEqual(result.missingGates, ["payoutEndToEnd"]);
});

test("PREPARATION, TEST, SUSPENDED and RETIRED never enable paid transactions", () => {
  for (const status of ["PREPARATION", "TEST", "SUSPENDED", "RETIRED"]) {
    const market = readyMarket();
    market.status = status;
    const result = evaluateMarketReadiness(market, NOW);
    assert.equal(result.paidTransactionsEnabled, false, status);
    assert.equal(result.paymentAcceptanceEnabled, false, status);
    assert.equal(result.providerPayoutEnabled, false, status);
  }
});

test("unknown state and malformed country code fail closed but do not hide explicitly public pages", () => {
  const market = readyMarket();
  market.status = "ACTIVE_NOW";
  market.countryCode = "FRA";
  const result = evaluateMarketReadiness(market, NOW);
  assert.equal(result.countryCode, null);
  assert.equal(result.paidTransactionsEnabled, false);
  assert.equal(result.publicAccess, true);
});

test("expired, future or missing approval fails closed", () => {
  for (const approval of [
    { approvedBy: "reviewer", approvedAt: "2026-12-07T17:00:00Z", reviewDueAt: "2026-12-07T17:59:59Z" },
    { approvedBy: "reviewer", approvedAt: "2026-12-08T17:00:00Z", reviewDueAt: "2027-01-07T00:00:00Z" },
    { approvedBy: "", approvedAt: "2026-12-07T17:00:00Z", reviewDueAt: "2027-01-07T00:00:00Z" }
  ]) {
    const market = readyMarket();
    market.approval = approval;
    assert.equal(evaluateMarketReadiness(market, NOW).paidTransactionsEnabled, false);
  }
});

test("public access and provider registration remain separate from payment eligibility", () => {
  const market = readyMarket();
  market.status = "PREPARATION";
  market.gates = {};
  const result = evaluateMarketReadiness(market, NOW);
  assert.equal(result.publicAccess, true);
  assert.equal(result.providerRegistrationEnabled, true);
  assert.equal(result.paidTransactionsEnabled, false);
});

test("both payment acceptance and provider payout capabilities are required", () => {
  for (const capability of ["paymentAcceptance", "providerPayout"]) {
    const market = readyMarket();
    market.capabilities[capability] = false;
    const result = evaluateMarketReadiness(market, NOW);
    assert.equal(result.paidTransactionsEnabled, false, capability);
    assert.equal(result.paymentAcceptanceEnabled, false, capability);
    assert.equal(result.providerPayoutEnabled, false, capability);
  }
});
