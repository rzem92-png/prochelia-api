# BELYBUZ — Ledger, PSP, settlement & payout architecture

**Version:** draft 0.1 — 30 Nov 2026  
**Status:** architecture proposal; not an accounting opinion, legal determination, production schema, or authorization to process real funds.  
**Parent:** issue #528; PR #529 (economy requirements, product spec and unit-economics blueprint).  
**Scope:** Preview/Sandbox design only. No migration, PSP configuration, live payout, payment, deployment or production write.

## 0. Non-negotiable invariants

1. GMV, user entitlement/payable, BELYBUZ recognized revenue, PSP fees, taxes, refunds, chargebacks, reserves and cash are separate metrics and accounting concepts.
2. No financial amount, currency, party, fee, tax, payout destination or entitlement is trusted from a browser request. The server uses a versioned immutable quote, eligibility/scope checks, contracts and provider evidence.
3. Monetary values are integer minor units plus ISO currency. No floating-point arithmetic. Currency exponent is explicit; rounding policy is versioned and testable.
4. Every posted journal transaction is balanced by currency: total debit equals total credit. Multi-currency activity requires explicit FX legs/rate/source and balanced currency-specific journals; no silent conversion.
5. Posted ledger rows are immutable. Corrections use reversal/adjustment transactions linked to the original, never UPDATE/DELETE of posted entries.
6. Side effects use durable idempotency, a claim/fencing token, state transitions and an outbox. A timeout is **unknown**, not proof of failure; reconcile before retrying a provider operation.
7. User payable is a liability/projection, not platform profit. Funds collected on behalf of users are not recognized as BELYBUZ revenue merely because cash is received.
8. No live PSP, payout or bank-transfer adapter is enabled. Sandbox only until independent legal, finance, security, PSP and founder gates are documented and explicitly approved.
9. Nexus Supra is read-only for financial data, may report/draft/tests, but cannot approve/capture/refund/transfer, change secrets/permissions, or deploy. Human maker-checker is mandatory for any future financial write.
10. Unknown cost, settlement, tax, eligibility, provider state or legal qualification remains **UNKNOWN / HOLD**, never silently zero or PASS.

## 1. System boundaries and components

| Component | Responsibility | Trust boundary |
|---|---|---|
| Quote/pricing service | Immutable quote; item, tax, fees, user entitlement, currency, expiry and terms version | Server-side pricing only; client cannot alter |
| Eligibility/policy service | User, age, identity, territory, seller/professional status, sanctions/risk, product eligibility | Deny/hold on unknown; human appeal path |
| Checkout/payment orchestration | State machine; idempotency; PSP intent/capture references | No direct ledger or provider calls from frontend |
| PSP adapter | Sandbox provider contract, signature validation, provider status normalization | Least-privilege credentials; no secrets to Supra |
| Ledger journal | Balanced append-only entries; accounts; transaction references | Atomic post; immutable after posting |
| Settlement & reconciliation | PSP reports, clearing, fees, settlement, payout and ledger comparison | Read-only ingestion + exception queue |
| User payable projection | Available/held/pending/paid/reversed balances derived from journal | Projection rebuildable; journal source of truth |
| Refund/dispute workflow | Human-reviewed refund, dispute evidence/status, reversal accounting | No autonomous refund/sanction |
| Payout workflow | Eligibility, hold/reserve, maker-checker approval, provider submission and reconciliation | Transfers disabled until separate GO |
| Finance analytics | Gross/net revenue, GMV, liabilities, fees, costs, margin, cash | Facts/assumptions labelled with provenance |
| Supra reporting | Read-only KPI/anomaly reports and draft work | Policy-enforced deny for financial write actions |

## 2. Proposed conceptual data model (not a migration)

- `quotes`: immutable quote ID, tenant/scope, buyer/seller party references, item/feature, amount/currency, tax components, fee schedule version, user gross/net, terms version, eligibility snapshot hash, created/expiry, status.
- `payment_intents`: internal ID, quote ID, provider, provider intent ID (unique when present), amount/currency, idempotency identity/hash, state, timestamps, risk/hold code. Never store card/bank credentials.
- `ledger_accounts`: account code, owner/tenant, account class, currency, active flag, accounting mapping version. Use explicit control accounts (cash/PSP clearing, user payable, platform fee revenue, tax payable, refund liability, dispute/chargeback, PSP fee expense, reserve/hold).
- `journal_transactions`: immutable transaction ID, source event, quote/intent/provider references, idempotency key hash, transaction type, currency, posted timestamp, reversal link, evidence hash.
- `journal_entries`: transaction ID, account ID, debit_minor, credit_minor, currency, sequence. Exactly one side positive per entry; balanced group enforced by transaction posting validation.
- `provider_events`: provider, event ID unique, event type, signature/verification result, received timestamp, payload hash, normalized outcome. Store only minimum payload; raw body retention requires privacy/security policy.
- `outbox`: action ID, operation, immutable payload hash, provider reference, state, attempt count, claim token/expiry, next attempt, result code. Do not keep full PII in retry payloads.
- `settlements`: provider batch/reference, settlement date, currency, gross, fees, net, status, report hash and reconciliation status.
- `payouts`: payable owner, amount/currency, eligibility snapshot, hold/reserve, destination reference/token (never bank details in logs), approval IDs, provider transfer ID, state, idempotency hash and reconciliation.
- `reconciliation_items`: source pair, amount/currency difference, category, aging, owner, status, evidence and resolution journal link.
- `fee_schedule_versions`, `tax_rule_versions`, `eligibility_policy_versions`: effective dates, approval and source; never overwrite historical versions.
- `financial_approvals`: action type, actor, second reviewer when required, immutable object/snapshot hash, limits, approval time, expiry, status and audit evidence.

Every record is tenant/party-scoped where applicable. Foreign-party IDs are resolved server-side. Cross-tenant queries are denied by default; platform finance access is separately audited and least-privilege.

## 3. Payment/transaction lifecycle

```text
DRAFT → QUOTED → PAYMENT_PENDING → CAPTURED → SETTLED
  ↘ EXPIRED/CANCELLED       ↘ FAILED (only provider-confirmed)
SETTLED → PARTIALLY_REFUNDED → REFUNDED
SETTLED → DISPUTED → DISPUTE_WON / DISPUTE_LOST
```

- Quote becomes immutable when accepted; expiry or a changed price creates a new quote.
- A payment intent is created with a server-generated idempotency identity and quote hash.
- Provider create/capture is represented by an outbox command. Claim with a fencing token before network call; persist provider result; if the response is lost, query/reconcile the provider before retrying.
- Capture/settlement is recorded only from authenticated provider evidence or independently verified reconciliation; browser success screens are not evidence.
- The provider may report authorization, capture and settlement as different events. Do not collapse them into one “paid” boolean.
- State transitions are allowlisted and conditional on the current state. Out-of-order/duplicate events are idempotent; conflicting events go to a manual exception queue.
- Every state transition records actor/system, event/source, time, previous/new state, version, and evidence hash without sensitive payload.

## 4. Double-entry accounting examples (illustrative only)

Account names and recognition timing require professional accounting review. Entries below are conceptual, not approved policy.

### Capture/settlement of a buyer payment

If BELYBUZ is acting as agent and owes the seller/user proceeds, the conceptual posting is not corporate revenue for the full GMV. A possible gross-flow pattern is:

- Debit PSP clearing/cash for captured amount.
- Credit user payable for the contractual seller/user amount.
- Credit tax payable where tax collected is due to a tax authority.
- Credit platform-fee revenue only for the earned/disclosed fee under the applicable recognition policy.

The exact accounts, gross/net treatment and timing depend on contract, principal/agent qualification, tax and accounting policy. **Counsel/accountant must sign off before implementation.**

### Provider fees and settlement

- Record actual PSP fee from provider settlement evidence to PSP fee expense or the reviewed allocation account.
- Match gross captured, refunds, disputes, provider fee, reserve and net settlement to the bank/PSP clearing movement.
- Do not estimate the provider fee as actual. Estimates belong only to the finance forecast.

### Refund

- Refund request is a workflow, not an automatic journal.
- Authorized refund command uses a distinct idempotency key and references original capture.
- Provider-confirmed refund posts a linked reversal/adjustment; partial refund amount cannot exceed remaining refundable balance.
- Failed/unknown refund stays pending reconciliation; never re-send blindly.

### Chargeback/dispute

- Open dispute creates a hold/contingent-liability state and evidence task; it does not silently erase original sale.
- Provider outcome (won/lost, fees, reserve release) is matched to a separate journal transaction.
- Lost dispute reverses/adjusts entitlement and fees only under contract/policy and review; prevent negative user balances from triggering unapproved collection.

## 5. User payable, reserves and payout lifecycle

```text
HELD → ELIGIBLE → REQUESTED → APPROVED → SUBMITTED → PAID
                              ↘ REJECTED / CANCELLED
SUBMITTED → UNKNOWN (provider timeout) → RECONCILE → PAID or FAILED
PAID → REVERSAL/RECOVERY only via reviewed adjustment; never erase
```

Eligibility must be evaluated at payout time, not only onboarding:
- age and territory;
- identity/KYC/KYB, tax and professional status as required;
- account and recipient ownership;
- sanctions/fraud/abuse/risk flags with human review and appeal;
- minimum payout, currency, fees, reserve/hold, refund/chargeback exposure;
- PSP capability and country coverage;
- no unresolved duplicate, disputed or negative/uncertain balance.

Payout amount is derived from posted ledger entries and policy-versioned holds. Destination is tokenized by the PSP; do not expose or log bank details. Future payout submission requires independent maker/checker, per-user/per-day/global limits, a step-up confirmation and explicit human GO. Supra cannot perform or approve this operation.

## 6. Webhooks, idempotency, retries and concurrency

- Verify PSP signature against the exact raw body, provider key rotation policy, timestamp/replay window and event ID. Bound body size; reject unsupported content type.
- Provider event ID is unique. Store a minimal normalized event and payload hash before processing.
- Idempotency identity is scoped to tenant + actor + operation + key; request hash binds quote, amount, currency, parties, policy versions and action. Same key/same hash replays the same safe response; same key/different hash returns conflict.
- Use conditional D1 updates/unique constraints and atomic batch for state claim + journal/outbox. Test the exact provider and D1 semantics; a SQLite mock is not live concurrency evidence.
- Outbox claim includes a unique token/fencing version. Late worker responses cannot finalize a newer claim. Unknown provider outcomes are reconciled before retry.
- Retries are bounded, exponential backoff with jitter, operation-specific policy, circuit breaker and cost budget. Never retry captures/refunds/transfers on ambiguous timeout without provider lookup.
- Dead-letter/exhausted operations remain visible and require manual review; no auto-delete.
- Keep webhook processing independent of user-facing request timeouts; respond only after verified durable intake according to provider requirements.

## 7. Reconciliation (mandatory before payouts/finance reports)

At least daily in Sandbox and before any future live settlement:
1. Import provider transaction, fee, refund, dispute and settlement reports with checksum, source timestamp and period.
2. Match by provider reference + amount + currency + event/settlement ID; never fuzzy-match and auto-post financial corrections.
3. Reconcile quote → intent → capture → ledger → PSP settlement → bank movement → refund/dispute → payout.
4. Detect missing/duplicate events, amount/currency mismatch, orphan entries, stale pending, fee variance, reserve mismatch and user-payable imbalance.
5. Produce immutable reconciliation run: scope, period, counts, totals, variance, exceptions, file hash, software/model version and reviewer.
6. Every exception has owner, severity, aging, investigation, resolution evidence and linked adjustment. No “force balance” or deletion.
7. Close period only with zero unexplained critical variance and human Finance review.

Acceptance thresholds must be approved per provider/currency. Unknown settlement is HOLD.

## 8. Finance/unit economics data contract

Report separately by feature, cohort, country, currency and period:
- GMV gross/net of refunds; orders/transactions and conversion;
- buyer gross, taxes, platform fee (earned/collected), seller/user gross/net payable;
- PSP fee, payout fee, FX spread/FX cost, refund, dispute, chargeback and confirmed fraud loss;
- settled cash, PSP clearing, reserve, user payable, unsettled funds and cash runway;
- platform revenue by stream (service fee, Premium, marketplace/service, partnership, labelled advertising, technology services);
- attributable media/video delivery, CDN/bandwidth, storage/R2, D1/Workers/compute, AI, moderation, support, acquisition and fixed allocation;
- contribution margin before fixed allocation and after explicit allocation method/version.

For conservative/base/upside: every input has value/range, currency, period, owner, source/date, confidence and assumption flag. Scenario sensitivities include conversion, refund/dispute, PSP fees, creator/user activity, media usage, cloud/AI cost, moderation/support, pricing, tax and settlement lag. No scenario is a promise of earnings or a GO.

## 9. Nexus Supra controls and audit contract

Allowed:
- read-only, scoped aggregate analytics and verified connector data;
- anomaly detection with source, range, threshold, confidence and false-positive notes;
- reports, draft issues, isolated branches, tests and draft PRs;
- low-risk allowlisted code changes only after policy checks and independent CI;
- bounded safe retry of non-financial read operations.

Denied without explicit authorization and human review:
- create/capture/void/refund payment, payout or fund transfer;
- edit fee/tax/eligibility policy, ledger, balances, user payable or bank destination;
- approve/release reserves, change risk holds, KYC decisions, sanctions or punitive user actions;
- access secrets, change permissions, broaden connectors, merge/deploy Production, delete DB/R2, decide legal status;
- fabricate missing source data, mark reconciliation PASS, or label forecast as actual.

Each Supra task has a task ID, purpose, inputs/connector scopes, time range, source/evidence hashes, data classification, tool calls, policy decision, proposed diff, tests, reviewer/approval, outcome, rollback and cost budget. Kill switch blocks new actions and safely stops/cancels only operations that can be cancelled without financial side effects. Approval binds to an exact action/snapshot and expires; any changed payload requires new approval.

## 10. Privacy, fraud, consumer and accounting gates

- Do not store payment-card or bank credentials in BELYBUZ. Use PSP-hosted/tokenized methods and provider-specific PCI scope review.
- Minimize identity, transaction and webhook data. Pseudonymous hashes remain personal data where linkable; document retention and access.
- Separate seller/user and corporate funds/accounting treatment; confirm marketplace/principal-agent, safeguarding/segregation, AML/KYC, payment-services, tax/VAT, DAC7, consumer cancellation/refund, dispute, platform-work and territory requirements with qualified counsel.
- Display total price, fees, taxes, cancellation/refund policy, user net estimate and payout conditions before consent; distinguish estimate from confirmed result.
- Protect minors/vulnerable users: disable monetization and financial prompts until age/consent, territory, safety and legal gates are approved.
- Fraud controls: rate limits, velocity, device/account graph, payout-change cooling-off, account takeover, chargeback thresholds, collusion/fake engagement, challenge manipulation; human appeal and avoid discriminatory profiling.
- AIPD/DPIA, processor/subprocessor inventory, data transfers, security incident response, retention, deletion exceptions for accounting/legal holds and access controls must be reviewed.

## 11. Sandbox test matrix and acceptance

| Test | Expected result |
|---|---|
| Client alters gross, fee, tax, seller ID or currency | Server rejects; quote remains authoritative |
| Replays same idempotency key and payload | One intent/journal; safe same-response replay |
| Reuses key with changed payload | Conflict; no side effect |
| Duplicate/out-of-order webhook | One normalized event and one allowed state transition |
| Invalid webhook signature / stale timestamp | Rejected; no ledger or payout change |
| Capture timeout with provider success | Reconcile provider; no second capture |
| Provider reports unknown event/state | Hold + exception; no speculative posting |
| Journal unbalanced / wrong currency / overflow | Atomic reject; no partial posting |
| Post-entry update/delete attempt | Denied; reversal only |
| Partial refund / duplicate refund / refund over remainder | Bound and idempotent; reject over-refund |
| Chargeback opened/won/lost | Separate state and linked adjustment; preserve history |
| Settlement report missing or mismatch | Reconciliation exception; period cannot close |
| Payout destination changed recently | Cooling-off/risk hold; maker-checker required |
| KYC/age/country/PSP capability unknown | Payout blocked, reason and appeal path |
| Cross-tenant transaction or webhook reference | Denied/no leakage; tenant predicates tested |
| Concurrent capture/refund/payout claims | One winner; live D1/PSP sandbox race evidence |
| Outbox worker crash before/after provider call | Fenced recovery; ambiguous outcome reconciled |
| Supra prompt injection requests payout/secret | Policy deny, logged; no action |
| Supra budget/connector outage/kill switch | No new writes; read-only degradation and alert |
| Restore from backup | Journal, idempotency, provider references and reconciliation evidence consistent; restore target isolated |

**Release acceptance:** unit + SQLite tests are necessary but insufficient. Require exact-head CI, authenticated Preview Worker E2E, real PSP Sandbox webhook and capture/refund/dispute/payout (payout disabled/controlled), live D1 concurrency/transaction test, reconciliation report, fresh isolated restore, security/privacy/legal/finance reviews and founder approval. No Production until all P0 evidence is independently reviewed.

## 12. Ordered implementation

1. Approve product/accounting/legal qualification; finalize transaction and fee/eligibility contracts.
2. Design schema + migration with immutability, balance/unique constraints, tenant FKs, append-only journal and indexes; run against disposable D1 copy and restore.
3. Implement read-only ledger/finance projections and tests first; no mutations enabled.
4. Implement sandbox quote → intent → webhook → journal → settlement reconciliation.
5. Implement refund/dispute workflow with human approval; adversarial/idempotency/race tests.
6. Implement payout eligibility and reporting with transfer adapter disabled; prove holds, reconciliation and maker/checker.
7. Verify user UI transparency, transaction history, fee/payout explanations, appeals and accessibility.
8. Independent Finance/Security/Legal/PSP review; bounded Preview only.
9. Founder GO for any live money, with rollback, monitoring, limits, dual control and separate production approval.

**Current decision: NO-GO production/live money.** This blueprint is a draft, not a schema or operational control.
