# ORBIT reservation preflight contract (prototype only)

## Purpose
Evaluate a candidate budget reservation against trusted usage and a ledger snapshot. This is a pure preflight decision and never creates a reservation.

## Decision outcomes
- `eligible`: the snapshot indicates that candidate totals fit all caps. Integration must still atomically reserve before execution.
- `blocked`: one or more cost, unit or duration caps would be exceeded.
- `replay`: the same scoped idempotency key and fingerprint/estimate already exist; return the original reservation identifier and status without creating another.
- `conflict`: reservation identifier collision or same scoped idempotency key with changed request/fingerprint/estimate.
- `scope_conflict`: a reservation identifier collides across tenant/owner scope; do not reveal the foreign record. Idempotency keys are scoped to tenant+owner, so identical keys in different scopes are independent.
- `version_conflict`: expected ledger version differs from the snapshot version.
- `invalid`: malformed input/ledger, duplicate keys/IDs, currency mismatch, unsafe numbers or overflow.

## Accounting
Only same-tenant, same-owner records in `reserved` status whose expiry is later than trusted `nowMs` are included. Usage, active reservations and candidate estimate are summed in safe integer minor units/counts/seconds. Exact cap equality is allowed. Expired/released/consumed records are not added as active reservations; consumed actual usage must be reflected in the trusted usage totals.

## Idempotency and expiry
The same key is replay-protected while a retained ledger record exists, including expired or released reservations; it is not silently reused. A matching fingerprint and estimate returns the existing ID/status. Changed content is a conflict. Retention and key uniqueness must be enforced by the persistence layer.

## Required atomic integration (not implemented)
1. Derive tenant and owner only from authenticated server context.
2. Fetch policy, usage, reservations and ledger version in that exact scope.
3. Re-evaluate idempotency inside the transaction.
4. Insert reservation and increment ledger version atomically under a unique `(tenant_id, owner_id, idempotency_key)` constraint and scope-safe reservation-ID uniqueness.
5. On version/unique race, re-read and return replay/conflict or retry boundedly; never double-reserve.
6. Only a committed reservation may authorize a separately gated operation; execution still requires independent permission, consent, safety, and cost controls.
7. Reconcile actual usage, release/refund policy, expiry cleanup, audit events, privacy/retention, alerts and abuse/rate controls.

## Limits
A snapshot helper cannot prevent concurrent overspend, cannot prove estimates, cannot reserve or meter funds, and is not authorization. No AI invocation, build, publish, payment, storage, route, migration or deployment is implemented.
