const MAX_MINOR = Number.MAX_SAFE_INTEGER;
const isMinor = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_MINOR;
const bps = (value) => Number.isInteger(value) && value >= 0 && value <= 10000;
const safeMinor = (value) => Number.isSafeInteger(value) && Math.abs(value) <= MAX_MINOR;

function project({ opening_cash_minor, monthly_revenue_minor, monthly_fixed_costs_minor, variable_cost_rate_bps, receivables_due_minor, payables_due_minor, horizon_months, revenue_decline_bps, fixed_cost_increase_bps }) {
  const rows = [];
  let cash = opening_cash_minor;
  let runway_month = cash <= 0 ? 0 : null;
  let minimum_cash_minor = cash;
  for (let month = 1; month <= horizon_months; month += 1) {
    const revenue = Math.round(monthly_revenue_minor * (10000 - revenue_decline_bps) / 10000);
    const fixedCosts = Math.round(monthly_fixed_costs_minor * (10000 + fixed_cost_increase_bps) / 10000);
    const variableCosts = Math.round(revenue * variable_cost_rate_bps / 10000);
    const oneOffNet = month === 1 ? receivables_due_minor - payables_due_minor : 0;
    const netOperating = revenue - fixedCosts - variableCosts;
    const change = netOperating + oneOffNet;
    if (![revenue, fixedCosts, variableCosts, oneOffNet, netOperating, change].every(safeMinor)) {
      return { ok: false, code: "FINANCIAL_PROJECTION_OVERFLOW", rows: [] };
    }
    cash += change;
    if (!safeMinor(cash)) return { ok: false, code: "FINANCIAL_PROJECTION_OVERFLOW", rows: [] };
    minimum_cash_minor = Math.min(minimum_cash_minor, cash);
    if (runway_month === null && cash <= 0) runway_month = month;
    rows.push({
      month,
      revenue_minor: revenue,
      fixed_costs_minor: fixedCosts,
      variable_costs_minor: variableCosts,
      one_off_net_minor: oneOffNet,
      net_operating_minor: netOperating,
      closing_cash_minor: cash
    });
  }
  return { ok: true, rows, runway_month, minimum_cash_minor, ending_cash_minor: cash };
}

/**
 * Deterministic cash-flow scenario model. Inputs are explicit, caller-supplied
 * assumptions, not forecasts or advice. No external data or side effects.
 */
export function buildNexusFinanceScenario(input = {}) {
  const allowed = [
    "currency", "opening_cash_minor", "monthly_revenue_minor",
    "monthly_fixed_costs_minor", "variable_cost_rate_bps",
    "receivables_due_minor", "payables_due_minor", "horizon_months",
    "revenue_decline_bps", "fixed_cost_increase_bps"
  ];
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !allowed.includes(key)) ||
      allowed.some((key) => !Object.hasOwn(input, key))) {
    return { ok: false, code: "INVALID_FINANCE_SCENARIO_SCHEMA", scenario: null };
  }
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency)) {
    return { ok: false, code: "INVALID_FINANCE_CURRENCY", scenario: null };
  }
  for (const key of ["opening_cash_minor", "monthly_revenue_minor", "monthly_fixed_costs_minor", "receivables_due_minor", "payables_due_minor"]) {
    if (!isMinor(input[key])) return { ok: false, code: "INVALID_FINANCE_AMOUNT", field: key, scenario: null };
  }
  if (!bps(input.variable_cost_rate_bps) || !bps(input.revenue_decline_bps) || !bps(input.fixed_cost_increase_bps)) {
    return { ok: false, code: "INVALID_FINANCE_RATE", scenario: null };
  }
  if (!Number.isInteger(input.horizon_months) || input.horizon_months < 1 || input.horizon_months > 24) {
    return { ok: false, code: "INVALID_FINANCE_HORIZON", scenario: null };
  }

  const base = project({ ...input, revenue_decline_bps: 0, fixed_cost_increase_bps: 0 });
  const stress = project(input);
  if (!base.ok || !stress.ok) return { ok: false, code: "FINANCIAL_PROJECTION_OVERFLOW", scenario: null };
  return Object.freeze({
    ok: true,
    code: "SCENARIO_CALCULATED",
    scenario: Object.freeze({
      currency: input.currency,
      unit: "minor_currency_unit",
      horizon_months: input.horizon_months,
      assumptions: Object.freeze({
        opening_cash_minor: input.opening_cash_minor,
        monthly_revenue_minor: input.monthly_revenue_minor,
        monthly_fixed_costs_minor: input.monthly_fixed_costs_minor,
        variable_cost_rate_bps: input.variable_cost_rate_bps,
        receivables_due_minor: input.receivables_due_minor,
        payables_due_minor: input.payables_due_minor,
        revenue_decline_bps: input.revenue_decline_bps,
        fixed_cost_increase_bps: input.fixed_cost_increase_bps
      }),
      base_case: Object.freeze(base),
      stress_case: Object.freeze(stress),
      interpretation: "Mechanical scenario based only on supplied assumptions; not a prediction, accounting opinion or financing recommendation."
    })
  });
}
