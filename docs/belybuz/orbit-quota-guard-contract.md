# ORBIT quota preflight contract (prototype only)

## Inputs
- Request estimate: integer cost in minor currency units, units, duration in seconds, and ISO-style three-letter uppercase currency code.
- Trusted policy caps: maximum cost, units, duration, and currency.
- Already-accounted usage: integer cost, units, and duration in the same scope as the policy.

## Decision
- Invalid shape, unknown fields, accessors, inherited shape, negative/fractional/unsafe numbers, invalid currency, mismatched currency or arithmetic overflow fail closed.
- The guard returns `allowed` only when estimated totals are at or below all caps.
- It returns `blocked` with dimension-specific reason codes when any cap would be exceeded.
- Cost is represented in minor currency units; no floating-point rounding or currency conversion occurs.

## Required integration controls (not implemented)
- Policy and usage must be fetched from trusted tenant/owner scope and cannot be client-overridden.
- Actual consumption must be measured independently and reconciled; estimates are not guarantees.
- A budget reservation requires atomic persistence/locking or equivalent concurrency control. This helper does not reserve budget and cannot prevent concurrent requests overspending.
- A preflight decision is not authorization to execute, spend, invoke AI, build, publish or deploy.
- Establish caps, alerting, refund/reconciliation and abuse controls before integration.

## Explicit non-goals
No persistence, reservation, metering, auth, execution, payment, AI invocation, build, deployment or production behavior is implemented.
