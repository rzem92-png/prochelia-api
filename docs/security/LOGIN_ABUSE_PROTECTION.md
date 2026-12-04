# Login abuse protection — layered rate limiting

## Current controls

- The login endpoint already has a persistent, atomic per-source-IP limit of 10 mutating requests per 60-second window.
- This is useful against a single noisy source but is not sufficient against credential stuffing distributed across many source IPs.
- This change adds a second independent account-identity bucket for valid login email addresses.

## Account bucket

- Configure `AUTH_RATE_LIMIT_PEPPER` as a Worker secret containing at least 32 cryptographically random bytes (store a high-entropy encoded value, not a human password).
- The normalized email is transformed with HMAC-SHA-256 over the domain-separated value `prochelia:auth-login:v1:<normalized-email>`.
- Only the 64-character hexadecimal HMAC is stored in the existing `security_rate_limits.subject_hash` column. Raw email is never written to the rate-limit table or security event metadata.
- The account bucket is limited to 40 attempts per 15-minute window; the IP bucket remains 10 per minute for login.
- Both counters use atomic SQLite/D1 UPSERT with `RETURNING`, so concurrent requests cannot lose increments.
- Missing or undersized pepper fails closed for syntactically valid login identities. Configure the secret before enabling this version in an environment that serves login traffic.

## Privacy and operational caveats

- HMAC pseudonymization is not encryption and does not make email data anonymous. Restrict access to D1, limit retention, and keep the pepper outside D1, logs, source control, and model prompts.
- Rotating the pepper changes account pseudonyms and starts new buckets; coordinate rotation and monitor abuse. Never reuse the webhook signing secret as this pepper.
- The account bucket counts all valid login attempts, not only failures. The threshold is deliberately higher than the IP bucket to reduce impact on normal users. Monitor false positives and adjust only with evidence.
- A successful login still consumes a counter. The mechanism does not replace MFA/passkeys, breached-password screening, bot challenges, anomaly detection, or session revocation.
- Rate limiting is defense in depth, not a guarantee against distributed denial of service. Use edge/WAF controls and operational monitoring as additional layers.

## Rollout

This code path fails closed when `AUTH_RATE_LIMIT_PEPPER` is absent or too short. Add it as a Worker secret in a controlled environment before accepting login traffic. Do not commit the value or include it in CI logs. This PR does not change production secrets or deploy anything.
