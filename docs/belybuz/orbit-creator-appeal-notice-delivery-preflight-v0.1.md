# ORBIT Appeal outcome notice delivery safety preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Scope
Check a proposed in-app delivery attempt against notice/recipient snapshots, idempotency fingerprint shape, delivery state, sequential attempt count and short expiry. No queue or dispatch is activated.

## Checks
- prepared, unexpired notice and allowlisted in-app channel
- active recipient, consent and creator/tenant binding
- strict purpose and scope
- unique delivery request and idempotency fingerprint format
- delivery state limited to not_started/retry_pending
- attempt number sequential, at most three attempts
- request after notice creation; attempt window <=5 minutes and before notice expiry

## Explicit limits
Idempotency is not verified against a persisted ledger. Recipient and consent are not rechecked against authoritative server records. `dispatchAllowed=false`, `deliveryStarted=false`, `notificationSent=false`, `paymentAuthorized=false` and `executionAllowed=false` remain explicit.

## Integration blockers
Atomic idempotency ledger, server-side consent/revocation recheck, rate limits, delivery provider isolation, privacy-safe logs, delivery receipts, retry/dead-letter policy, and adversarial end-to-end tests.
