# BELYBUZ — Global market activation policy

Status: design decision / Preview only. This document does not authorize payment processing, onboarding, transfers, deployment, or production activation.

## Product decision

BELYBUZ is designed for international access from the start. Public browsing and informational access may be global, but paid transactions are enabled only in markets that have passed the complete market-readiness gate.

The provider is intended to be the contractual seller of the service and the recipient of the service proceeds, with BELYBUZ acting as an intermediary/platform and charging a disclosed commission. This is the chosen commercial intent, not a legal conclusion and not a Stripe charge-type selection. The legal seller, merchant of record, payment flow, refund/dispute allocation, tax obligations, and regulated payment-services perimeter must be validated independently for each market before activation.

## Separate capabilities

Do not use one country-level boolean for all product behavior. Evaluate independently:

- `public_access`: visitor can browse public pages and market information.
- `provider_registration`: a provider may start registration.
- `provider_verification`: identity, business, beneficial-owner and sanctions checks can be completed.
- `paid_booking`: a customer can create a booking that requires payment.
- `payment_acceptance`: an approved payment provider can accept the payment for this transaction.
- `provider_payout`: an approved and tested route can settle funds to the provider.
- `refunds_and_disputes`: operational and financial handling is available.
- `tax_and_invoicing`: tax, invoicing and consumer disclosures are validated.
- `data_and_compliance`: privacy, retention, data transfer and local obligations are validated.

A market may allow public browsing while all paid-transaction capabilities remain disabled.

## Fail-closed market lifecycle

Use the following lifecycle:

- `PREPARATION`: research and configuration only; no provider onboarding or paid transaction.
- `TEST`: sandbox/test credentials and synthetic data only; no live payment or payout.
- `ACTIVE`: all required gates passed and activation explicitly approved.
- `SUSPENDED`: new paid transactions blocked; existing bookings remain accessible for support, refunds and legal obligations.
- `RETIRED`: no new transactions; historical records retained according to the retention policy.

Unknown, missing, stale, contradictory or unavailable evidence must evaluate to not enabled. Never infer eligibility from a country name, currency, customer IP, or the presence of a payment-method logo.

## Activation gate

A market can become `ACTIVE` only when all applicable checks have recorded evidence and an accountable reviewer:

1. Legal entity, seller identity, contractual seller role, marketplace/intermediary role and local licensing analysis.
2. Stripe/PSP written country and business-model eligibility, including connected-account country, charge type, settlement currency, cross-border corridor and payout destination.
3. Provider KYC/KYB, beneficial-owner verification, sanctions screening and ongoing account requirements.
4. Customer payment methods, authentication/SCA where applicable, currency presentation and successful sandbox end-to-end tests.
5. Provider settlement, reconciliation, failed payout, negative balance and recovery handling.
6. Refunds, cancellations, disputes, chargebacks, evidence submission and customer/provider support.
7. Tax/VAT, invoices, consumer information, pricing transparency and local consumer rights.
8. GDPR/privacy, data residency/transfer, retention, access controls and incident response.
9. Tenant isolation and authorization tests across at least two organizations.
10. Monitoring, alerting, audit trail, incident runbook and a tested market-level kill switch.
11. Explicit business and compliance approval recorded against the market configuration version.

No market should become active merely because another country passed.

## International payment architecture

The checkout user experience is independent from the Stripe funds flow. BELYBUZ may present an integrated checkout without deciding in advance whether a transaction uses a direct charge, destination charge, or another approved PSP flow.

Implement provider-specific adapters behind a payment orchestration boundary. Each adapter must declare its supported platform countries, provider countries, customer countries, currencies, payment methods, charge models, payout corridors and refund/dispute behavior. Reject any transaction when the exact combination is not supported.

Do not assume that Stripe Connect direct charges are automatically compatible with a marketplace storefront, nor that destination charges preserve the intended provider-as-seller allocation. Stripe documentation identifies different merchant-of-record, fee, refund, dispute and negative-balance consequences for these charge types. Legal and Stripe configuration review is required before selecting one.

Do not route around a PSP country restriction using a different country, entity, bank account, proxy, or unsupported transfer method. Any alternative local PSP must be licensed/authorized for the actual flow and reviewed for the relevant market.

## Country data model — design only

A future market registry should hold versioned, auditable configuration rather than hard-coded country assumptions. Suggested logical fields:

- `country_code`, `market_status`, `config_version`, `effective_at`
- capability flags listed above
- `provider_psp`, `provider_account_country`, `customer_country_scope`
- allowed `currencies` and `payment_methods`
- allowed `charge_models` and payout corridors
- references to legal, tax, privacy, PSP approval and E2E evidence
- `approved_by`, `approved_at`, `review_due_at`, `suspension_reason`

Persist evidence and approval metadata. Never store payment credentials or identity documents in this registry. Sensitive onboarding data belongs with the PSP or an approved KYC provider.

Any schema migration must be a separate reviewed migration with tenant-scoped access controls, tests and a tested Preview backup/restore. This document does not introduce a D1 migration.

## France, EEA and Algeria

- France is the initial validation market because the operating company is planned to be incorporated in France.
- Other EEA markets, the UK, Switzerland, the US, Canada and additional countries are candidates only; availability must be checked for the exact BELYBUZ business model, connected-account setup, provider country and customer country.
- Algeria remains a candidate market, not an enabled payment market. Do not promise Stripe local connected accounts or payouts without explicit current Stripe eligibility evidence. Evaluate a locally authorized PSP or another lawful settlement arrangement separately, including foreign-exchange, tax, consumer, data and cross-border rules.
- International customers may browse BELYBUZ, but cannot complete a paid booking unless the customer, provider, service location, PSP route and payout corridor are all approved.

## Operational invariants

- Deny by default when market configuration or PSP evidence is missing.
- Never silently switch a provider's seller country or payment route.
- Never capture a payment unless the corresponding provider and payout route are eligible.
- Do not hold or delay funds unless the legal and PSP model expressly supports it.
- Do not promise escrow or safeguarded funds without the required legal authorization and PSP product.
- Keep payment idempotency, immutable audit records, reconciliation and tenant scoping.
- A market suspension blocks new transactions but must not disable lawful servicing of existing transactions.
- NEXUS SUPRA may monitor evidence and recommend actions; it must not autonomously activate markets, change payment routes, issue refunds, transfer funds, or change production settings.

## Current release boundary

This is a design document for review. It does not activate Stripe Connect, create connected accounts, accept payments, issue refunds, make transfers/payouts, create D1 tables, run migrations, deploy Workers/Pages, merge PRs, or enable production.
