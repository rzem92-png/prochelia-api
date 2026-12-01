# BELYBUZ CB-007 — Outbox revocation/reconciliation preflight v0.1

Pure, fail-closed assessment of proposed cancel, reconcile, or inspect actions.

- Exact tenant/event/consumer binding; strict schema.
- Timestamp ordering and status validation.
- Delivered/cancelled are terminal; delivered is never reversed.
- Dead-letter requires manual review; attempting is blocked pending lease authority.
- Cancel/reconcile are candidates only; authoritative storage and precondition recheck are required.
- No persistence, cancellation, reconciliation write, dispatch, retry, notification, or external side effect. `executionAllowed=false`.
