# BELYBUZ CB-007 — Outbox dispatch eligibility preflight v0.1

Pure envelope check over a supplied outbox record. Requires exact tenant/event/consumer binding, strict schema, payload fingerprint shape, timestamp coherence, status enum and attempt count.

Queued/retry returns an eligibility candidate only. Delivered is non-eligible; dead-letter and retry-limit states require manual review; attempting is blocked because lease verification is outside this module.

No storage lookup, event authenticity validation, lease/lock check, dispatch, retry scheduling, mutation, status update, notification, or external side effect. `executionAllowed=false`.
