# BELYBUZ — Creator ledger, reconciliation and settlement contract

Status: implementation contract proposal; no API, SQL migration, PSP adapter, payout or financial balance is implemented by this document.

## 1. Purpose

Define the auditable financial record between buyer payment, platform fees, provider fees, taxes, reserves, refunds, disputes and creator settlement. The ledger is the source of truth for accounting facts. UI calculators and AI recommendations are never authoritative balances.

## 2. Financial vocabulary

- **Order total**: amount accepted from the buyer under the purchased offer version.
- **Provider captured**: amount confirmed by the payment provider for the correct merchant account, order, currency and capture.
- **Clearing**: funds confirmed by the provider but not yet reconciled to settlement evidence.
- **Gross sales**: recognized commercial amount under the reviewed accounting policy; not necessarily equal to cash received or creator payable.
- **Platform fee**: fee calculated using the versioned rule disclosed at purchase.
- **Provider fee**: provider fee supported by provider statement or verified fee event.
- **Tax liability**: tax amount determined under the applicable reviewed tax treatment.
- **Reserve/hold**: restricted amount only where justified by documented policy, contract and law.
- **Creator payable**: amount eligible for settlement after all relevant checks; not a promise of immediate payout.
- **Payout**: transfer confirmed by the PSP/bank, distinct from a request or instruction.
- **Refund / chargeback**: separate financial events with compensating entries; never deletion of the original sale.

## 3. Ledger invariants

1. Store all monetary values as integer minor units with an ISO 4217 currency. Never use floating point for ledger postings.
2. Every journal is balanced per currency: total debits equal total credits.
3. Posted entries are immutable. Corrections are compensating journals linked to the original.
4. Every posting has unique idempotency scope/key, source event, tenant scope, actor/system identity, rule version, timestamp and correlation ID.
5. Provider webhook payloads are untrusted until signature, account, event ID, amount, currency, order mapping, freshness and replay checks pass.
6. No creator payable is derived from a pending authorization, unverified webhook, client value or local UI estimate.
7. No payout is recorded as completed until provider/bank confirmation is reconciled.
8. Currency conversion is not implicit. Cross-currency journals require an explicit FX rate source, timestamp, rounding policy and separate review.
9. Negative payable, excess refunds, duplicate settlement and out-of-scope tenant references fail closed and create an auditable exception.
10. A reconciliation mismatch freezes only the affected settlement scope unless risk evidence requires a wider emergency stop.

## 4. Logical journal model

A future normalized model must support:
- journal header: journal_id, tenant_id, source_type, source_id, currency, status, idempotency_key, rule_version, created_at, posted_at;
- journal lines: line_id, journal_id, account_code, debit_minor, credit_minor, creator_id nullable, order_id nullable, metadata reference;
- provider events: provider, provider_account_id, provider_event_id, event_type, verified_at, payload_hash, processing_state;
- reconciliation batches: provider statement reference, period, currency, totals, matched/unmatched counts, status and reviewer;
- settlement batches: creator, currency, eligible amount, hold amount, provider payout reference, status and approval evidence;
- exception cases: mismatch category, scope, evidence references, owner, resolution and audit history.

This is a logical model only, not migration-ready DDL. It must be reconciled with existing canonical tenant and accounting tables before schema design.

## 5. Example posting sequence (illustrative only)

For a buyer payment of 10,000 EUR cents, with an illustrative platform fee of 1,000 cents, provider fee 250 cents, tax liability 0 cents and reserve 500 cents, the arithmetic remainder is 8,250 cents. This example does not define BELYBUZ pricing, tax treatment, or creator settlement rules.

A possible clearing journal:
- Debit PSP clearing: 10,000
- Credit seller gross clearing: 10,000

A later allocation journal:
- Debit seller gross clearing: 10,000
- Credit platform fee revenue: 1,000
- Credit PSP fee expense/clearing: 250 (accounting sign and presentation to be approved)
- Credit reserve liability: 500
- Credit creator payable: 8,250

Exact debit/credit direction and account taxonomy must be approved by a qualified accountant. The example is a conceptual allocation, not an instruction to post these entries.

## 6. Refund and dispute mechanics

- Refund eligibility references the exact purchased offer/terms version and the verified order state.
- Partial refunds are bounded by captured amount less prior successful refunds; requests are idempotent.
- Refund request, provider acceptance and provider-confirmed completion are separate states.
- Chargebacks remain distinct from refunds and retain provider evidence, deadlines and representment outcomes.
- If funds were already settled, recovery must use an explicit receivable/reserve policy approved by finance/legal; never silently create a negative creator balance.
- Ticket/access revocation follows verified policy outcome and preserves an audit trail.
- An agent may summarize evidence and recommend action; only a human with scoped authority can approve high-impact refunds or settlement holds/releases.

## 7. Reconciliation algorithm

1. Import a provider settlement statement through an authenticated, least-privilege integration.
2. Validate file/source identity, period, currency, merchant account, schema version and cryptographic integrity where available.
3. Normalize each provider row without discarding the original reference or source hash.
4. Match using provider account + provider transaction/charge ID + currency + amount + order mapping.
5. Detect duplicates, missing rows, amount/currency mismatches, fee variance, unexpected refunds, chargebacks and payout failures.
6. Produce immutable match results and an exception queue; never auto-adjust a journal to force a match.
7. Require human review for material or ambiguous variances.
8. Close the batch only when control totals and unresolved-exception policy pass.
9. Retain the source statement and normalized evidence under the reviewed retention schedule.

## 8. Settlement eligibility

A creator amount becomes eligible only if all applicable predicates pass:
- verified provider capture and settlement evidence;
- offer/order not cancelled, refunded, disputed or chargeback-blocked;
- seller and payout destination verified by the PSP under applicable rules;
- identity/business/tax checks completed as required;
- platform fees, provider fees, taxes and reserves calculated using versioned approved rules;
- no unresolved high-risk trust, sanctions, fraud or reconciliation hold;
- minimum payout threshold and payout schedule satisfied;
- required human approval for the specific settlement batch recorded.

A destination change, amount change, currency change or beneficiary change invalidates prior approval and requires a new action-bound approval.

## 9. Agent governance

NEXUS SUPRA may calculate scenarios from authorized, reconciled data, detect anomalies, explain assumptions and propose a settlement hold or review. It cannot change a ledger, release a hold, initiate payout, alter fee rules or decide a dispute. ÉLÉNA may recommend creator growth strategies but cannot promise earnings or modify financial policy. Sensitive actions require a human approval bound to exact creator, amount, currency, action, rule version and expiry.

## 10. Required tests

- Balanced journal invariant for every currency and posting type.
- Duplicate event and duplicate statement row idempotency.
- Forged signature, wrong merchant account, replayed and stale event rejection.
- Out-of-order provider events do not downgrade a verified capture.
- Currency and amount mismatch quarantines without payable.
- Partial refund cumulative bound and duplicate refund behavior.
- Chargeback lifecycle distinct from refund lifecycle.
- Creator A cannot access creator B's ledger or payout evidence.
- Tenant A cannot enumerate tenant B's journals, statements or exceptions.
- No settlement with unresolved eligibility predicate.
- Destination or amount mutation invalidates prior approval.
- Concurrent settlement workers cannot pay the same payable twice.
- Provider outage, delayed settlement and payout failure remain recoverable.
- Journal immutability and compensating-entry correctness.
- Reconciliation control totals and exception freeze behavior.

## 11. Implementation gates

1. Canonical auth and tenant scope confirmed for every financial route.
2. Existing accounting schema and ledger semantics reviewed; no parallel ledger is created.
3. Qualified accounting/tax/legal review of account mapping and recognition policy.
4. PSP adapter selected; sandbox account and verified webhook tests complete.
5. Isolated synthetic data tests for all invariants and concurrency.
6. Backup/restore qualification on isolated Preview copy.
7. Explicit approval for the exact Preview pilot and exact commit.
8. Production remains a separate legal, security, finance and operational release decision.

No production payments, remote D1 migrations, R2 operations, secrets changes or payouts are authorized by this document.
