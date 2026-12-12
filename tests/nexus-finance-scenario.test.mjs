import test from "node:test";
import assert from "node:assert/strict";
import { buildNexusFinanceScenario } from "../src/belybuz/nexus-finance-scenario.js";

const input = (overrides = {}) => ({
  currency: "EUR",
  opening_cash_minor: 1000000,
  monthly_revenue_minor: 500000,
  monthly_fixed_costs_minor: 300000,
  variable_cost_rate_bps: 2000,
  receivables_due_minor: 100000,
  payables_due_minor: 50000,
  horizon_months: 6,
  revenue_decline_bps: 2000,
  fixed_cost_increase_bps: 1000,
  ...overrides
});

test("finance scenario returns base and downside cash-flow paths in integer minor units", () => {
  const result = buildNexusFinanceScenario(input());
  assert.equal(result.ok, true);
  assert.equal(result.scenario.base_case.rows.length, 6);
  assert.equal(result.scenario.stress_case.rows.length, 6);
  assert.equal(result.scenario.unit, "minor_currency_unit");
  assert.ok(result.scenario.stress_case.ending_cash_minor < result.scenario.base_case.ending_cash_minor);
  assert.equal(result.scenario.stress_case.rows[0].one_off_net_minor, 50000);
});

test("finance scenario identifies the first cash exhaustion month", () => {
  const result = buildNexusFinanceScenario(input({
    opening_cash_minor: 1000,
    monthly_revenue_minor: 0,
    monthly_fixed_costs_minor: 10000,
    receivables_due_minor: 0,
    payables_due_minor: 0
  }));
  assert.equal(result.scenario.base_case.runway_month, 1);
  assert.equal(result.scenario.stress_case.runway_month, 1);
});

test("finance scenario rejects missing fields, unknown fields, invalid currencies and non-integer amounts", () => {
  assert.equal(buildNexusFinanceScenario({}).code, "INVALID_FINANCE_SCENARIO_SCHEMA");
  assert.equal(buildNexusFinanceScenario(input({ surprise: true })).code, "INVALID_FINANCE_SCENARIO_SCHEMA");
  assert.equal(buildNexusFinanceScenario(input({ currency: "EURO" })).code, "INVALID_FINANCE_CURRENCY");
  assert.equal(buildNexusFinanceScenario(input({ opening_cash_minor: 10.5 })).code, "INVALID_FINANCE_AMOUNT");
  assert.equal(buildNexusFinanceScenario(input({ payables_due_minor: -1 })).code, "INVALID_FINANCE_AMOUNT");
});

test("finance scenario rejects unbounded rates and horizons", () => {
  assert.equal(buildNexusFinanceScenario(input({ revenue_decline_bps: 10001 })).code, "INVALID_FINANCE_RATE");
  assert.equal(buildNexusFinanceScenario(input({ variable_cost_rate_bps: -1 })).code, "INVALID_FINANCE_RATE");
  assert.equal(buildNexusFinanceScenario(input({ horizon_months: 25 })).code, "INVALID_FINANCE_HORIZON");
});

test("finance scenario reports overflow rather than returning unsafe monetary values", () => {
  const result = buildNexusFinanceScenario(input({
    opening_cash_minor: Number.MAX_SAFE_INTEGER,
    monthly_revenue_minor: Number.MAX_SAFE_INTEGER,
    monthly_fixed_costs_minor: 0,
    variable_cost_rate_bps: 0,
    receivables_due_minor: 0,
    payables_due_minor: 0,
    horizon_months: 2,
    revenue_decline_bps: 0,
    fixed_cost_increase_bps: 0
  }));
  assert.equal(result.code, "FINANCIAL_PROJECTION_OVERFLOW");
});
