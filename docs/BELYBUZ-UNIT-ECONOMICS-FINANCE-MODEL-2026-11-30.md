# BELYBUZ — Unit economics and finance model blueprint

**Version:** draft 0.1 — 2026-11-30  
**Status:** model specification/template, not a forecast. No values are invented.  
**Parent:** vision #529; implementation plan; issue #528.

## 1. Model rules

- Separate actuals, estimates, assumptions, forecasts, accounting recognition and cash.
- GMV is not platform revenue. User earnings are not BELYBUZ profit distributions.
- Every metric includes currency, period, territory, feature, cohort, source, observed date, confidence, owner and definition version.
- Unknown or unavailable cost is shown as unknown, not zero.
- Forecast conservative/base/upside scenarios independently. Include sensitivities and ranges; do not promise earnings or profitability.
- Taxes, reserves, chargebacks, pending settlements and provider fees are not ignored.
- Model safety, privacy, moderation and support costs as operating costs; never optimize by removing safeguards.

## 2. Metric dictionary

| Metric | Definition | Source/owner | Notes |
|---|---|---|---|
| GMV | Sum of eligible gross transaction values before refunds, excluding duplicate/replay and test events | Ledger/Finance | Report gross and net of refunds separately |
| Buyer total | Amount charged/authorized to buyer incl. displayed taxes/fees | PSP + quote | Separate authorization, capture, settlement |
| User gross earnings | User entitlement from own transactions before platform fees, refunds, taxes and adjustments | Ledger | Not corporate profit |
| Platform fee revenue | Earned platform fee per contract/transaction and recognition rule | Ledger/accounting | Separate earned, billed, collected |
| Premium revenue | Subscription revenue by plan, refunds, period and recognition | Billing/accounting | Optional subscription |
| Marketplace/service revenue | Service fees, listing fees or tool charges, separately by type | Ledger/accounting | Not seller GMV |
| Partnership revenue | Contracted campaign/tool revenue | CRM/accounting | Sponsor disclosure costs |
| Advertising revenue | Clearly labelled ads, net/gross contract and ad-serving costs | Ad system/accounting | Respect privacy and disclosure |
| PSP costs | Provider processing, FX, payout, dispute, network and other fees | PSP reports | Actual vs estimate |
| Refunds | Approved, submitted, confirmed and settled refunds | Ledger/PSP | Full/partial; reason |
| Chargebacks/disputes | Open, won, lost, fees, reserves and liability | PSP/ledger | Cohort and aging |
| Fraud losses | Confirmed loss, prevented amount, false-positive cost | Risk | Don't double count chargebacks |
| User payable | Net amount owed to users, held/eligible/pending/paid | Ledger | Liability, not expense/profit |
| Video/bandwidth | Streaming, transcoding, delivery, CDN and egress cost | Cloud telemetry/invoice | By session/minute/GB/region |
| Storage | R2, media, backup and retention costs | Cloud invoice | Storage class, GB-month, operations |
| Database/compute | D1/Workers, CPU, reads/writes, queues, scheduled jobs | Cloud invoice/telemetry | Feature/tenant/country where safe |
| AI cost | Model/API tokens, inference, vector, gateway, agents | Provider billing | Agent/task/cost cap |
| Moderation/safety | Human review, tools, escalation, appeals, incident response | Ops | Per activity/cohort |
| Support | Ticket cost, refund/dispute handling, account recovery | Support | Contact rate and resolution |
| Acquisition | Marketing/partnership/creator acquisition costs | Marketing/Finance | CAC by cohort/channel |
| Taxes | VAT/sales tax, withholding, corporate tax etc. by qualification | Accounting/counsel | Not guessed |
| Contribution margin | Revenue less directly attributable variable costs and losses | Finance | Define cost allocation version |
| Cash flow | Actual receipts/payments and timing | Treasury | Unsettled funds and reserves separated |
| Runway | Cash available / net burn under stated assumptions | Treasury | Scenarios, not guarantee |

## 3. Transaction-level formulas

Let:
- `buyer_gross` = validated quote total captured (minor units);
- `tax` = tax amount collected/remitted where applicable;
- `user_gross` = seller/user gross entitlement under contract;
- `platform_fee` = BELYBUZ's earned contractual fee;
- `psp_fee` = provider actual fee;
- `refund` = settled refund amount;
- `chargeback_loss` = settled loss plus provider fees;
- `fraud_loss` = confirmed incremental loss not already included;
- `reserve` = cash/liability reserve held (not revenue);
- `payout` = confirmed amount paid to user.

Do not infer these from client-supplied values. Each derives from immutable quote, ledger and provider evidence.

### Platform revenue
`recognized_platform_revenue = recognized_service_fees + recognized_premium + recognized_marketplace_services + recognized_partnerships + recognized_advertising + recognized_technology_services`

Recognition follows accounting policy and contracts. Gross funds collected on behalf of users are not platform revenue.

### User net
`user_net_entitlement = user_gross - disclosed_platform_fee_from_user - settled_refunds_or_adjustments - applicable_withholding`

Provider costs should be allocated according to contractual disclosure; do not subtract unknown PSP fees from user net silently.

### Contribution margin
`contribution_margin = recognized_platform_revenue - attributable_psp_costs - refund_costs - chargeback_losses - fraud_losses - variable_infrastructure - moderation_support - variable_acquisition_costs`

Report both:
- `contribution_margin_before_fixed`;
- `contribution_margin_after_allocated_fixed` with allocation method/version.

### Cash
`net_cash_change = cash_receipts - cash_payments - refunds_paid - payouts_paid - provider_costs_paid - taxes_paid - operating_costs_paid`

Cash, settlement, reserves and user payable are distinct. GMV and pending provider settlements are not available cash.

## 4. Feature/cohort/country dimensions

For every eligible feature:
- country, currency, legal entity/contract model;
- feature version and fee version;
- user cohort/eligibility date and channel;
- activity type (support, membership, event, challenge, marketplace, collaboration, Premium, ad, technology);
- transaction state and settlement period;
- PSP/provider, cost allocation and refund/dispute status;
- user age/eligibility segment only where legally permitted and minimized;
- privacy-safe aggregation; no raw identity/payment data in executive reports.

## 5. Scenario input template

No numerical forecast is populated until source data is approved.

| Input | Unit | Conservative | Base | Upside | Source/date/confidence |
|---|---|---|---|---|
| Eligible users | users | TBD | TBD | Actual cohort or assumption |
| Monetization opt-in | % | TBD | TBD | Observed/assumption |
| Active payers | users | TBD | TBD | Actual/assumption |
| Transactions per payer | tx/user/month | TBD | TBD | Actual/assumption |
| Average transaction | currency/tx | TBD | TBD | Actual/assumption |
| Refund rate | % GMV | TBD | TBD | PSP/assumption |
| Chargeback rate | % GMV | TBD | TBD | PSP/assumption |
| Fraud loss | currency/period | TBD | TBD | Risk ledger |
| Platform take rate | % | TBD | TBD | Contract/approved fee |
| PSP processing | % + fixed | TBD | TBD | Contract/invoice |
| Payout cost | currency/tx | TBD | TBD | PSP |
| Video delivery | cost/session-minute | TBD | TBD | Provider invoice/telemetry |
| Storage | cost/GB-month | TBD | TBD | Cloud invoice |
| Compute/DB | cost/request or usage | TBD | TBD | Cloud invoice |
| AI | cost/task or tokens | TBD | TBD | Provider invoice |
| Moderation | cost/activity | TBD | TBD | Ops actuals |
| Support | cost/contact | TBD | TBD | Support actuals |
| Acquisition | cost/activated user | TBD | TBD | Channel actuals |
| Taxes | %/currency | TBD | TBD | Counsel/accounting |
| Fixed cost | currency/month | TBD | TBD | Payroll/vendor actuals |

## 6. Sensitivity and break-even

Calculate separately for each feature and territory:
- take rate vs average transaction and opt-in;
- PSP rate, payout frequency and dispute/refund rates;
- bandwidth/video consumption and storage retention;
- moderation/support contacts per activity;
- AI use per active user and per incident;
- conversion, retention and acquisition costs;
- fixed staffing, legal, insurance and compliance costs.

Break-even must state whether it is transaction-level, feature-level, entity-level or consolidated; include timing, reserve requirements and cash constraints. Do not assume growth/retention from watch-time optimization alone.

## 7. Treasury, settlement and controls

- Daily/periodic reconciliation of provider balance, captured funds, pending settlements, bank, refunds, disputes, payout and ledger.
- Separate user payable, platform revenue, tax payable, PSP payable, reserves and suspense.
- No negative/overdrawn payout without explicit policy and approval.
- Reconciliation exception has owner, age, amount/currency, reason and resolution evidence.
- Cash forecasting includes settlement delays, payout schedule, reserves, chargebacks, taxes and operating burn.
- Financial write actions use server quotes, idempotency, immutable ledger, maker-checker/dual-control where required, limits and emergency stop.

## 8. Nexus Supra reporting contract

Every report:
- time range, data freshness, environment, country/cohort/feature;
- verified actuals with source links/IDs;
- assumptions and model version;
- conservative/base/upside results and sensitivities;
- confidence and missing data;
- margin/cash/liability distinctions;
- anomalies, prioritized recommendations, reversibility/risk;
- no legal advice or guarantee;
- no action without policy permission; write proposals linked to diff/issue and approvals.

## 9. Required data before a forecast is usable

1. Approved feature definitions, contracts and fee schedule.
2. Real transaction data (sandbox until launch), quote and ledger events.
3. Provider fee schedule and settlement/reconciliation reports.
4. Infrastructure invoices and telemetry for video, bandwidth, storage, D1, Workers, AI.
5. Moderation/support staffing and unit cost.
6. Refund, dispute and fraud actuals or clearly bounded assumptions.
7. Acquisition/cohort metrics and privacy/legal approvals.
8. Tax/accounting treatment and cash/reserve policy.
9. Data owner, freshness, retention and access policy.
10. Independent Finance review and founder approval of assumptions.

## 10. Gate

No financial forecast is represented as a business case until data provenance and assumptions are reviewed. No feature, PSP, payout or Production launch is authorized by this document. Current BELYBUZ remains NO-GO Production.
