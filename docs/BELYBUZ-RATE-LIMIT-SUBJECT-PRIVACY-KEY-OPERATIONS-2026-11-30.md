# BELYBUZ — Rate-limit subject privacy and key operations

**Status:** draft, stacked on PR #524. This is not a production secret configuration.

## Decision
Use keyed HMAC-SHA-256 of the normalized edge IP address rather than an unkeyed SHA-256. An unkeyed digest of IPv4/IPv6 is readily enumerable and must not be described as anonymization. The subject remains pseudonymous personal data while linkable.

## Runtime contract
- Binding name: `RATE_LIMIT_HASH_KEY`, a Worker secret; never a plain variable in Wrangler config, repository, logs, telemetry, issue text or tests.
- Require at least 32 UTF-8 bytes. Missing/invalid key returns HTTP 503 for protected mutating requests before any D1 statement (fail closed).
- Use HMAC-SHA-256; store only the digest and window counters. Do not persist the raw IP.
- Test-only keys are synthetic and must never be reused in any deployed environment.
- The current limiter candidate does not configure this secret; its deployment is blocked until a secret is generated, set in the correct environment, and independently verified without exposing it.

## Key lifecycle
1. Generate a cryptographically random key of at least 32 bytes (e.g. `openssl rand -base64 32`; treat the resulting text as secret).
2. Set via the approved Cloudflare secret-management process separately for Preview and Production. Do not use `wrangler.jsonc` or commit it.
3. Verify presence/length using a non-disclosing deployment gate; never echo the value.
4. Rotation changes the HMAC subject and resets effective counters for active windows. Plan rotation at a UTC minute-window boundary, assess abuse risk, monitor briefly, and document the rotation. Emergency rotation is permitted for compromise but may temporarily reset rate-limit state.
5. Retention and cleanup of window rows must be migration-backed, bounded, reviewed and tested; no runtime DDL or deletion of evidence without policy.

## Release gates
- Review ingress provenance for `CF-Connecting-IP` on all direct Worker, Pages proxy and service-binding routes.
- Verify exact D1 schema/unique constraint and actual D1 UPSERT/RETURNING behavior in isolated Preview; SQLite unit tests alone are insufficient.
- Validate concurrent requests and threshold semantics against real D1 in a disposable test environment.
- Privacy review of purpose, retention, access, and logging; update processing inventory.
- No production deployment, live write or secret change is authorized by this draft.
