# BELYBUZ — Commerce, events and creator revenue contract

Status: implementation contract proposal. This document does not create routes, database tables, PSP integrations, tickets, balances or payouts.

## 1. Scope and boundary

This contract specifies the first commercial vertical to implement after identity, tenant isolation, rights and payment-provider qualification: organizer-managed events with ticket offers, buyer orders, verified payment state and creator revenue accounting.

It is deliberately narrower than the full BELYBUZ ecosystem. The same primitives may later support courses, premieres, game sessions and paid live experiences, but those products must declare their own policy and lifecycle rather than inherit event assumptions silently.

## 2. Actors and authority

| Actor | Allowed actions | Explicitly not implied |
|---|---|---|
| Organizer owner | Create event draft, invite scoped collaborators, propose ticket tiers, submit for review | Publish, collect money or issue refunds unless separately authorized |
| Event manager | Edit assigned event fields and attendee operations | Change payout destination, platform fee or legal terms |
| Buyer | View public offer, create checkout intent, access own order and ticket | Change price, payment state, refund outcome or ticket validity |
| Support reviewer | Review evidence and propose a resolution | Execute a refund without independent approval |
| PSP adapter | Create provider checkout and verify signed provider events | Decide product rights or organizer eligibility |
| NEXUS SUPRA | Analyze cost, exposure, pricing assumptions, anomalies and reconciliation | Move funds, refund, settle or change legal terms |
| ÉLÉNA | Recommend audience, programme, creator and partnership strategy | Publish or commit BELYBUZ to a partner |
| Human approver | Approve a precisely scoped high-impact action | Approve a different amount, target or version than the displayed request |

All authorization is server-side. UI visibility is not an authorization control.

## 3. Resource and request contracts

Every tenant-owned resource must be resolved from authenticated identity and server-side membership. Never trust a client-supplied tenant_id, seller_id, organizer_id, amount_minor, currency, provider_status, is_paid, refund_status or payout eligibility flag.

### Event draft

POST /api/v1/events

Request fields:
- workspace_id
- title (bounded plain text)
- description (bounded plain text)
- event_type (allowlisted enum)
- starts_at and ends_at (RFC 3339 timestamps)
- timezone (IANA timezone identifier)
- capacity (positive integer or explicitly unlimited where policy permits)
- accessibility (structured, bounded declaration)
- cancellation_policy_version

Server-derived:
- tenant_id, organizer_id, created_by
- initial state=draft
- immutable audit event

Reject invalid timezone, end-before-start, overlong fields, unsupported event types, inaccessible workspace, and capacity below zero. Draft creation must not publish the event or create a ticket offer.

### Ticket offer

POST /api/v1/events/{event_id}/offers

Request fields:
- name
- description
- quantity
- price_minor (integer, non-negative; zero-price offers require an explicit free-entry policy)
- currency (ISO 4217 allowlist)
- sales_start_at, sales_end_at
- refund_policy_version
- terms_version
- per_order_limit

Server derives seller, tenant, event scope and eligibility. The offer remains draft until rights, organizer verification, tax/consumer disclosures, capacity and cancellation/refund policy checks pass. Price changes create a new offer version; existing confirmed orders retain the exact purchased version and terms.

### Order intent

POST /api/v1/commerce/orders

Request fields:
- offer_id
- quantity
- buyer_confirmation referencing the currently displayed terms version

Server recalculates price and availability from authoritative offer state. It creates a short-lived pending_payment order and idempotent checkout request. The client cannot provide a total, fee, seller net or provider payment status. The response exposes only a provider-hosted checkout URL/reference and an expiry timestamp; never card data.

## 4. State machines

### Event

draft -> submitted_for_review -> approved -> scheduled -> live -> completed

Alternative terminal or exceptional states:
- rejected (with reason category and appeal path)
- cancelled
- postponed (requires a replacement schedule and buyer communication)
- suspended (trust/safety or legal review)

Only an authorized human role can transition submitted_for_review -> approved. A scheduled event may not become live if organizer verification, venue/safety requirements, capacity, moderation coverage or required rights evidence are unresolved.

### Offer

draft -> submitted_for_review -> approved -> on_sale -> paused -> sold_out | expired | withdrawn

An offer cannot enter on_sale unless the event is approved, seller eligibility is current, the terms are versioned and the remaining sale quantity is consistent with event capacity. Pausing sales must not erase existing orders.

### Order

created -> pending_payment -> paid -> fulfilled

Exceptional transitions:
- pending_payment -> payment_failed | expired | cancelled
- paid -> partially_refunded | refunded | disputed
- disputed -> paid | chargeback_lost only after verified provider outcome and review

Provider webhooks are evidence, not direct commands. Verify signature, provider account, event identity, amount, currency, order mapping, freshness and replay/idempotency before applying a transition. Out-of-order events must be safely reconciled against provider state; never downgrade a paid order solely because a delayed failure event arrives.

### Ticket

A ticket is minted only after verified payment or explicit authorized complimentary allocation. Ticket claims are opaque, unguessable, revocable and checked server-side. QR content must not expose personal data or be treated as proof by itself. Scanning is rate-limited, records the gate/device and time, and uses an atomic check-in operation to prevent concurrent replay.

## 5. Ledger invariants

- Monetary amounts are integer minor units with currency; no floating-point arithmetic.
- Each posted transaction is balanced per currency and immutable.
- Corrections use compensating entries; never edit or delete posted entries.
- Provider event IDs and internal idempotency keys are unique within their documented scope.
- Pending authorizations are not revenue and are not creator earnings.
- Refunds, fees, reserves, chargebacks and settlements are distinct ledger events.
- Creator payable is derived from verified settled funds, disclosed platform fee, PSP fees, taxes where applicable, refunds, disputes, reserve policy and eligibility checks.
- A UI estimate is labelled estimate and never exposed as withdrawable balance.
- Reconciliation compares internal ledger totals with provider settlement reports and bank/payout evidence; mismatches create a review case and freeze affected settlement scope.

Suggested posting sequence for a successful payment:
1. Record provider-confirmed gross receipt in a clearing account.
2. Record platform fee and PSP fee according to versioned rules.
3. Record applicable tax liability and reserve/holdback where legally and contractually justified.
4. Record creator payable only when eligibility and settlement rules pass.
5. Record payout only after provider/bank confirmation.
6. On refund or chargeback, post separate compensating entries and update order/ticket state.

Exact account codes and accounting treatment require accountant/legal review before implementation.

## 6. Refund, cancellation and disputes

- Every offer displays the applicable cancellation/refund terms before checkout.
- Refund eligibility is computed from the purchased terms version, event status, applicable law and verified order state.
- A support agent may recommend a refund; execution requires an authorized human approval bound to order, amount, currency, reason, approver, expiry and policy version.
- Partial refunds cannot exceed the remaining refundable amount.
- Duplicate refund requests are idempotent.
- Chargebacks are not treated as ordinary refunds and must preserve provider evidence and deadlines.
- Cancelled or postponed events trigger a deterministic communication and remedy workflow, not an AI-generated promise.
- Appeals and evidence retention follow a documented retention schedule.

## 7. API error semantics

Use stable machine-readable error codes and a correlation ID. Suggested codes:
- AUTH_REQUIRED
- SCOPE_FORBIDDEN
- RESOURCE_NOT_FOUND
- VALIDATION_FAILED
- TERMS_VERSION_STALE
- OFFER_NOT_ON_SALE
- CAPACITY_EXCEEDED
- IDEMPOTENCY_CONFLICT
- CHECKOUT_EXPIRED
- PROVIDER_UNAVAILABLE
- PROVIDER_EVENT_INVALID
- REQUIRES_HUMAN_REVIEW
- SETTLEMENT_HELD
- RATE_LIMITED

Do not reveal whether another tenant's resource exists. Cross-tenant reads should return the same externally observable result as an unknown resource where appropriate.

## 8. Required security and reliability tests

### Authorization and isolation
- Buyer A cannot read Buyer B's order, ticket, receipt or personal details.
- Organizer A cannot access Organizer B's events, offers, attendees or ledger.
- A collaborator with event-edit permission cannot change payout, fee, legal terms or refund authority.
- Every route rejects forged tenant, seller, organizer and role identifiers.
- Tenant switching invalidates stale client data and pending requests.

### Payments and ledger
- Forged, unsigned, stale, replayed and wrong-account webhooks are rejected.
- Duplicate valid webhook produces one state transition and one ledger posting.
- Out-of-order webhook sequence cannot downgrade a verified paid order.
- Amount/currency/order mismatch is quarantined and never credited.
- Partial/full refund, chargeback win/loss and payout failure reconcile correctly.
- Ledger balances per currency and remains immutable after posting.
- Reconciliation mismatch blocks only the affected settlement scope and opens an auditable case.

### Ticketing and capacity
- Concurrent last-seat purchases cannot oversell capacity.
- Expired checkout releases inventory safely.
- Duplicate and concurrent QR scans cannot admit twice.
- Revoked tickets fail validation; valid tickets reveal minimal attendee data.
- Complimentary allocations are authorized, capped and auditable.

### Operational resilience
- Provider outage does not mark orders paid or create creator payable.
- Retries use bounded exponential backoff and stable idempotency keys.
- Queue leases expire safely; dead-letter cases are observable and recoverable.
- Logs omit card data, authentication tokens, full QR secrets and unnecessary personal data.
- Feature flags default closed; emergency stop can pause sales and settlements independently.

## 9. Release gates

Before a Preview pilot:
1. Reconcile this contract with the canonical tenant/auth model and migration chain.
2. Complete PSP adapter selection and sandbox end-to-end tests.
3. Review consumer, tax, ticketing, privacy, accessibility and event safety requirements for the pilot jurisdiction.
4. Implement server-side authorization and negative isolation tests.
5. Implement ledger and provider reconciliation tests.
6. Test refunds, chargebacks, ticket replay and capacity races.
7. Validate backup/restore on an isolated qualified copy before any remote schema operation.
8. Obtain named human approval for the specific Preview pilot and exact commit.

Production remains a separate decision requiring its own legal, security, operational and financial evidence and explicit approval.

## 10. Explicit non-goals

This contract does not authorize or implement:
- public investment, lending, profit-sharing or pooled crowdfunding;
- guaranteed creator earnings or platform-funded advances;
- automatic payouts, refunds, contract signatures or legal commitments by agents;
- live payment processing, ticket issuance or real event publication;
- production deployment, D1 migration, R2 operation or secret changes.

## 11. Implementation sequence

1. Confirm identity, workspace membership and tenant-scope contract.
2. Implement event draft/read/update with authorization tests only.
3. Implement offer draft/versioning and review workflow.
4. Implement order intent with a fake provider adapter in tests only.
5. Add a sandbox PSP adapter behind a closed feature flag.
6. Verify webhooks, idempotency, ledger and reconciliation.
7. Add ticket minting and atomic check-in.
8. Run abuse, accessibility, load, privacy and restore qualification.
9. Pilot in Preview only after explicit approval.
