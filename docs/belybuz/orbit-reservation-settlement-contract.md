# ORBIT reservation settlement guard — prototype

Pure transition helper only. It does not persist, authorize from a session, bill, meter, execute or deploy.

## Transitions
- `reserved -> consumed`: trusted `usage_meter` actor, actual usage is required, currency must match. Actual usage is retained in the returned record; estimate overruns are flagged for reconciliation, never silently capped.
- `reserved -> released`: authenticated owner scoped to the reservation may release; no actual usage payload.
- `reserved -> expired`: system-expiry actor only and trusted time must be at/after expiry.
- Terminal replay requires the matching trusted actor role: usage-meter for consumed, exact owner identity for released, system-expiry for expired. Payloads must match terminal record; replay does not increment version, and cross-terminal transitions conflict.

## Fail-closed checks
Exact plain-object shape, IDs, SHA-256 fingerprint, estimates, actual amounts, tenant+owner scope, actor tenant, status/action, version/time, version exhaustion and accessor/proxy errors. Malformed input does not throw.

## Required integration
Trusted auth context, tenant/owner verification, transaction/CAS on record version, append-only settlement event, actual usage source validation, ledger reconciliation, unique idempotency, privacy/retention, fraud/abuse limits and independent execution authorization. Expiry/release must not erase replay history before the retention contract permits it.

## Non-goals
No payment, refund, execution, D1, route, storage, scheduled job or production changes. This guard is not an accounting system or proof of actual usage.
