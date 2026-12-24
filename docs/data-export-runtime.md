# BELYBUZ personal export runtime — gated contract

## Current implementation boundary

This module implements the first controlled personal-export slice only. The supported catalogue is exactly:

- Scope: `PERSONAL` (the authenticated user only)
- Format: `JSON`
- Category: `profile`

It does **not** yet export organization records, DATA_SUBJECT requests for another person, activity, missions, documents, finance, private evidence, CSV or ZIP. It is not yet a complete GDPR portability package. Do not describe it as such.

## Runtime kill switch and required bindings

All HTTP routes and the Queue consumer remain disabled unless `EXPORT_JOBS_ENABLED=true`. The HTTP routes require the feature flag and `DB`. Read/status and cancellation deliberately require only D1 so an operator or account owner can inspect or stop an existing job during a temporary R2/key outage. Creation and download additionally require:

- `EXPORT_BUCKET`: private R2 bucket binding with `put()`, `get()` and `delete()`
- `EXPORT_ENCRYPTION_KEY`: current high-entropy secret (minimum 32 characters)
- `EXPORT_ENCRYPTION_KEY_VERSION`: version identifier (1–40 safe characters); runtime rejects key material shorter than 32 characters before accepting jobs

Creation additionally requires `EXPORT_QUEUE`, a Queue producer binding with `send()`. Token rotation for a READY job requires storage configuration; for QUEUED/RETRY_WAIT jobs it requires the Queue producer so dispatch can be retried. The Queue consumer and purge worker require D1, R2 and encryption configuration.

The optional `EXPORT_ENCRYPTION_KEYS_JSON` is a secret JSON object mapping historical key versions to key material, for example `{"v1":"<secret>","v2":"<secret>"}`. Keep old versions available until every artifact encrypted with them has expired and been purged. Never put key material in source control, logs, comments, fixtures or client responses.

No binding, secret, bucket, Queue or environment flag is configured by this change. `wrangler.jsonc` is intentionally unchanged. Missing configuration produces a fail-closed 503.

## HTTP contract

All routes require the normal authenticated session cookie and are scoped to `auth.user.id`.

### Create

`POST /api/data-exports/jobs`

Headers:
- `Idempotency-Key`: 16–128 characters from the accepted safe character set
- `Content-Type: application/json`

Body:
```json
{"format":"JSON","categories":["profile"]}
```

The request body must be `application/json`, is streamed and limited to 4 KiB. A successful response is 202 and returns a random one-use download token once. The database stores only its SHA-256 hash. Idempotency keys are hashed before persistence; a canonical request fingerprint detects key reuse with a different payload.

If Queue publication fails after the durable job/outbox transaction, the job remains queued and the response reports `dispatch_pending`. Retrying the same idempotency key attempts to publish the pending outbox record again.

### Status / cancel / recover token / download

- `GET /api/data-exports/jobs/{job_id}`
- `POST /api/data-exports/jobs/{job_id}/cancel`
- `POST /api/data-exports/jobs/{job_id}/token` — rotates the previous token and resets the one-use counter
- `GET /api/data-exports/jobs/{job_id}/download` with `X-Export-Download-Token`

A job identifier alone is never authorization. Each request rechecks the authenticated requester. Status and cancellation remain available with D1 alone, including when R2 or the encryption key is unavailable. Download is blocked closed unless storage is configured. Token rotation for a READY job also requires storage; for QUEUED/RETRY_WAIT it requires the Queue producer. Download tokens are hashed, expire after at most 15 minutes, and are checked before R2 access; they are consumed atomically only after the encrypted object and plaintext have passed integrity checks. A minimal append-only `DOWNLOAD_AUTHORIZED` audit event and one-use token consumption commit in the same D1 batch before the response body is served. Responses are private and `no-store`.

## Queue and artifact lifecycle

1. D1 inserts the job; schema triggers append a minimal audit event and create the outbox row in the same database transaction.
2. The dispatcher claims the outbox row with a short lease and publishes `{type:"EXPORT_JOB",job_id}`. Publication is at-least-once; the consumer claims the job with a lease and bounded attempts.
3. Expired queued jobs are failed and acknowledged without reading user data or writing R2. The consumer currently projects only the allowlisted basic user profile columns. Authentication hashes, session tokens and reset credentials are never selected.
4. A random data-encryption key encrypts the export with AES-256-GCM. That data key is wrapped with the configured key-encryption key. The encrypted object and manifest include SHA-256 digests; immediately after R2 upload the Worker reads the object back and recalculates both stored byte length and SHA-256 before allowing READY. Download independently recalculates the encrypted digest, unwraps/decrypts, then verifies the plaintext digest. The one-use download authorization audit and token consumption are executed in a single D1 batch so an audit-write failure rolls back token consumption; concurrent replays can consume at most one download.
5. The R2 key is private and opaque. No public object URL is created.
6. Cancellation is cooperative and checked before/after artifact storage. Retries are bounded; terminal failures are explicit.
7. The daily scheduled maintenance hook deletes expired artifacts and, after the retention grace period, redacts requester/subject identifiers and appends a purge audit event.

The scheduled hook runs only when a corresponding Cron trigger is configured and the feature flag/bindings are enabled. This PR adds no Cron trigger and performs no remote D1/R2/Queue operation.

## Required acceptance before activation

- Apply migration only to a disposable/isolated D1 copy after schema comparison and explicit approval.
- Test real Worker + D1 with two independent authenticated accounts and prove A cannot inspect, cancel, rotate tokens for, or download B's job.
- Configure and test the Queue consumer retry policy and a dedicated dead-letter Queue (DLQ); no Queue binding, retry policy or DLQ is configured by this PR. Align platform redelivery limits with the application attempt cap and prove redrive/reconciliation.
- Test Queue redelivery, concurrent claims, expired RUNNING/FINALIZING leases, max attempts, outbox recovery, cancellation races and dead-letter handling.
- Test private R2 upload/download, envelope key rotation, wrong-key failure, encrypted and plaintext tampering, missing objects and orphan cleanup.
- Test expiry, purge, identity redaction, audit append-only behavior and restoration.
- Extend the versioned export catalogue only after each table's ownership, tenant filter, allowed columns and retention policy have been independently reviewed.
- Keep BFF and frontend routes disabled until the full Pages → BFF → Worker → D1 → Queue → R2 → download journey passes.

Current CI proves unit/in-memory lifecycle behavior, SQLite migration invariants, syntax and Wrangler dry-run only. It does not prove live Cloudflare resources or production readiness.


The runtime consumes the immutable, versioned allowlist in `src/data-export-catalogue.js`. Catalogue version 1 enables only `PERSONAL / JSON / profile`; scope, format or category strings not defined by the catalogue are rejected. The review matrix in `docs/data-export-catalogue-v1.md` records excluded data sources and the evidence required before extending the catalogue.