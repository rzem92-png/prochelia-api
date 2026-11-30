# BELYBUZ — Auth login limiter retention (draft)

## Scope and behavior

- The canonical Preview migration `0020_auth_login_rate_limits.sql` already provides the `window_start` index; this candidate adds no schema change.
- Proposed retention is **24 hours from the 15-minute bucket's `window_start`**. This is a short operational window to retain pseudonymous HMAC bucket records briefly for incident/security investigation while minimizing storage and personal-data retention. The duration is a proposal and requires privacy/security owner approval.
- Cleanup is an hourly Cron event in the generated **Preview-only** Wrangler configuration, with a single SQL DELETE limited to **500 rows per invocation**, ordered by indexed `window_start`. It is not called from any HTTP request.
- The Preview environment variable `AUTH_LOGIN_RATE_LIMIT_CLEANUP_ENABLED` is generated as `false`. A human must explicitly enable it after the migration, observability, privacy/retention and approval checks.
- Production `wrangler.jsonc` is unchanged: no cleanup Cron, no enable flag, no secret, migration, deployment or remote write.

## Failure and recovery

- Missing DB/table or SQL failure causes the scheduled task to reject and emit a Cloudflare scheduled-event failure; authentication routes are not changed.
- Each run is bounded. If backlog exists, subsequent hourly runs drain additional batches; current code has no backlog metric/alert, so monitoring must be added or independently verified before enabling.
- Cleanup is idempotent and does not require `RATE_LIMIT_HASH_KEY`. It deletes expired pseudonymous buckets, not accounts or sessions.
- A key rotation changes HMAC subject hashes. This PR does **not** implement dual-key overlap or migrate hashes; coordinate a rotation after the new Worker is fully rolled out, expect old buckets to become unenforceable, and let retention remove them. Never rotate/replace a secret through this candidate.

## Acceptance evidence required

1. Exact-head CI green for syntax, integration tests, generated Preview config and Wrangler dry-run.
2. Human review of 24-hour retention and the privacy basis; confirm D1 schema/index exists on Preview.
3. Verify Preview Cron schedule and flag read-back before any deployment/activation.
4. Confirm scheduled failures and backlog alerting; run a controlled isolated Preview cleanup test with counts and rollback/recovery evidence.
5. Production remains NO-GO and cleanup disabled until separate authorization.
