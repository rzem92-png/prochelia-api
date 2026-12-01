# Outbox retry/backoff policy preflight v0.1

Validates retry timing as a non-binding candidate: attempts 1–8, previous-attempt consistency, tenant/event/consumer binding, allowlisted transient/rate-limit/timeout reason, exponential backoff starting at 30 seconds, capped at 1 hour with a 0.75–1.25 tolerance window, and a deadline within 24 hours.

No queue record is created, no retry is scheduled, no dispatch or mutation occurs. Integration must enforce idempotency, durable attempt state, dead-letter policy, retry exhaustion, clock source, jitter selection, and operator controls.
