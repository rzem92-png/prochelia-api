# BELYBUZ — Commerce and payments architecture (LIVE gifts, products, services)

Status: integration contract and release checklist. This document does not mean a PSP adapter or checkout is operational.

## Product scope

One commerce core must support three distinct purchase journeys:
1. LIVE gifts: a viewer purchases a clearly priced digital gift and sends it to the creator in an active LIVE session. The gift is a digital entitlement/event, not an unregulated cash balance. Any creator reward/settlement is a separate ledger event.
2. Product orders: a buyer purchases a listed physical or digital product from an identified seller, with stock/fulfilment, delivery, cancellation, refund and dispute state.
3. Service bookings: a buyer accepts a provider quote or server-priced offer, books a slot, and pays under the service lifecycle. Completion and provider settlement are separate verified transitions.

The three flows share payment orchestration, idempotency, ledger, receipts, refunds, disputes, reconciliation and seller/provider onboarding, but must retain distinct commercial and legal rules.

## Existing code inspection — verified boundary

The legacy Worker source contains payment_accounts, wallets, payment_transactions, payout_requests, webhook-event, dispute, reconciliation and audit tables, plus mission-payment and payout scaffolding. This is financial infrastructure, not a working checkout:
- paymentsConfigured() is hard-coded to return false.
- Mission payment creation only records a pending internal transaction and returns PAYMENT_PROVIDER_NOT_CONFIGURED.
- Manual payment finalization is rejected; verified PSP settlement is required.
- The webhook rejects financially final event types with ATOMIC_SETTLEMENT_LEDGER_REQUIRED until atomic settlement exists.
- No evidence was found in the inspected code of a complete Stripe/PSP adapter, LIVE gift checkout, product checkout, or their UI/API end-to-end journeys.
- The existing payment schema is mission-centric and does not establish a canonical order/gift/service commerce model or a verified tenant boundary.

Do not switch paymentsConfigured() to true, do not bypass the webhook guard, and do not activate money movement by setting environment variables.

## Required server-side flow

1. Authenticate buyer from the verified session; resolve seller/creator/provider ownership and tenant membership on the server.
2. Resolve a server-owned price snapshot: item/offer, currency, tax treatment, commission, provider fees, shipping (if applicable), discount and total. Never trust browser-supplied amounts, seller verification, commission or payout.
3. Create a durable pending purchase/order with a unique idempotency key and immutable price snapshot.
4. Ask a reviewed PSP adapter to create the payment intent/checkout session. Store only provider references and safe metadata; never store raw card data.
5. Verify provider webhooks cryptographically against the raw body, deduplicate provider event IDs, and atomically settle by internal purchase/transaction ID. Out-of-order, duplicate, replayed and contradictory events must be safe.
6. Write balanced append-only ledger entries and an outbox event in the same database transaction/batch boundary. Never credit a creator wallet based only on a browser redirect or client assertion.
7. For LIVE gifts, atomically consume the purchased gift entitlement once, bind it to the intended LIVE session/creator, and emit the visible gift event only after the authoritative purchase state is confirmed. Prevent replay, recipient substitution and double delivery.
8. For products, reserve stock safely and define fulfilment, shipping, delivery evidence, cancellation, return and refund states.
9. For services, connect to the authenticated quote/booking/mission lifecycle; do not settle before the contractual completion/approval condition.
10. Process partial/full refunds, disputes, chargebacks, payout holds and reconciliation through explicit state transitions and audit records. Payouts must go only to a PSP-verified beneficiary account.

## Mandatory PSP adapter contract

A provider adapter must implement and be independently tested for:
- buyer payment intent/session creation and retrieval;
- seller/creator/provider onboarding and capability status;
- signed webhook verification and event normalization;
- capture/authorize semantics appropriate to each purchase type;
- full and partial refunds;
- marketplace split/commission handling where legally and contractually supported;
- provider payouts and payout status;
- dispute/chargeback lifecycle;
- reconciliation reports and idempotent retries.

Provider choice, platform-of-record responsibilities, merchant-of-record status, split payments, reserves and negative-balance handling require PSP contract review. A provider name or secret alone is never evidence of integration.

## Financial and consumer safeguards

- Use integer minor units, explicit currency and server-computed tax/fees; never floating-point money.
- Keep gift entitlements separate from withdrawable cash. Do not introduce a purchasable/redeemable stored-value wallet until country-specific e-money, payment-services, consumer and tax analysis approves the model.
- Show price, platform commission, recipient amount (where applicable), refund/cancellation rules and payout timing before confirmation.
- Add purchase confirmation, receipt, transaction history, support, accessible refund/dispute flow and clear charge descriptors.
- Protect minors: age-appropriate purchase controls, parental/guardian requirements where applicable, spending limits and anti-manipulation design; no pressure timers, deceptive scarcity or dark patterns.
- Add fraud/abuse controls, velocity limits, account takeover protection, sanctions/AML checks as required by the PSP and applicable law, and human review for holds/closures.
- Keep financial data access least-privilege; isolate tenants and sellers; audit every privileged change; never expose another user's wallet, order or payout.
- Determine VAT, digital-content withdrawal/consent, consumer cancellation, invoicing, seller status, tax reporting and cross-border rules per market. France/EU and Algeria require separate qualified legal/tax/PSP validation before launch.

## Required integration tests

Run against an isolated D1 test database and a PSP sandbox adapter:
- successful and declined LIVE gift, product and service purchases;
- no charge for unauthenticated or unauthorized buyers;
- seller/creator/provider and tenant isolation (including guessed IDs);
- price tampering, currency tampering, fee/commission tampering and stale price snapshot;
- duplicate requests and same idempotency key with changed payload;
- duplicate, invalid-signature, replayed, out-of-order and contradictory webhooks;
- atomic settlement, balanced ledger and exactly-once gift entitlement delivery;
- concurrent inventory reservation and concurrent booking;
- partial/full refund, cancellation, dispute, chargeback and payout failure;
- payout destination substitution and unverified seller/provider;
- reconciliation mismatch, PSP outage, D1 outage, retry, rollback and recovery;
- minors/spending limits, accessibility and receipt/refund journeys.

## Production gates

Keep PSP_ADAPTER, PSP_SANDBOX_E2E, TENANT_ISOLATION, BACKUP_RESTORE_E2E, SECURITY_LEGAL_REVIEW, LOAD_RECOVERY and HUMAN_RELEASE_APPROVAL closed until each has reviewable evidence. Add explicit evidence for LIVE_GIFT_E2E, PRODUCT_CHECKOUT_E2E, SERVICE_PAYMENT_E2E, REFUND_DISPUTE_E2E, WEBHOOK_LEDGER_RECONCILIATION and SELLER_PAYOUT_E2E.

**Current release decision: NO-GO.** The purchase-intent policy helper is a deterministic validation component only. It is not a checkout, PSP integration, ledger settlement or production payment capability.
