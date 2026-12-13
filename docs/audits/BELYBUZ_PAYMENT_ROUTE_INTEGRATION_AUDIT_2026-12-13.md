# BELYBUZ — Payment route integration audit (2026-12-13)

Status: source-level routing correction and Worker regression coverage. Not a PSP certification or production-readiness declaration.

## Finding

The payment implementation contained functions for status, provider onboarding, mission payment creation/finalization, payouts and signed webhooks. A direct scan of the main Worker router showed these functions were defined but not connected to the active request dispatch path. Their appearance in an informational list of routes was not evidence that the routes executed.

## Change made

The main Worker handler now dispatches the implemented routes to their existing guarded handlers:
- GET /api/payments/status
- POST /api/payments/onboard
- POST /api/payments/mission/create
- POST /api/payments/mission/finalize
- POST /api/payments/payout
- POST /api/payments/webhook

The dispatcher does not create new payment authority. Existing per-handler authentication/role checks remain in place. The outer Worker security middleware still applies origin checks and persistent rate limiting to mutations. The webhook still requires a valid HMAC signature and rejects financially final event types while atomic settlement is not implemented. Manual mission payment finalization remains rejected.

Dispute routes are intentionally not dispatched because corresponding complete handlers were not found in the inspected source. They must not be represented as operational.

## Worker integration tests added

The existing Worker integration test file now additionally verifies:
1. GET /api/payments/status reaches the payment handler and rejects an unauthenticated caller with HTTP 401, before attempting wallet schema creation.
2. POST /api/payments/webhook remains unavailable with HTTP 503 when D1-backed persistent rate limiting is not available.

These tests verify routing and fail-closed behavior only. They do not prove a successful signed webhook against real D1, a provider charge, a checkout, refund, payout, or any complete purchase journey.

## Remaining blockers

- Real PSP adapter and Stripe Sandbox E2E.
- Isolated D1 integration tests for valid/invalid signature, duplicate/replayed/out-of-order webhooks and atomic ledger settlement.
- Canonical commerce order model for LIVE gifts, products and services.
- Server-owned price snapshots, tax/commission calculation and seller/creator/provider tenant ownership.
- Exactly-once LIVE gift entitlement delivery.
- Product inventory/fulfilment/refund lifecycle and service quote/booking/completion lifecycle.
- Refunds, disputes, chargebacks, payout execution and reconciliation.
- Tenant isolation, D1 backup/restore, rollback, security/legal review and human release approval.

## Release decision

Production remains **NO-GO**. No real payments, deployment, remote migration or PR merge was performed.
