# NEXUS SUPRA — Preview operations and connector permissions

## Current operating mode

NEXUS SUPRA is a supervised Preview agent, not an unrestricted autonomous administrator.
The current release is `READ_ONLY_GOVERNED`: it may inspect approved technical evidence and produce bounded analyses, but it has no mutation tool for GitHub, Cloudflare, Stripe, business records, Finance, or Production.

The dedicated Worker is `belybuz-nexus-supra-preview`. It targets only the EU Preview D1 database
`e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`. The Production D1 ID is explicitly forbidden by the deployment workflow.

## Periodic supervision

Once deployed, the Durable Agent schedules:
- supervisor heartbeat every 300 seconds (5 minutes);
- evidence refresh every 900 seconds (15 minutes).

Reasoning is bounded to 3 model calls per hour and 12 per day. Evidence refresh is bounded to 6 calls per hour and 120 per day (96 scheduled refreshes plus 24 reserved operator reads). These are scheduled checks, not continuous real-time human monitoring.

The Agent deliberately reports tenant isolation as `NOT_VERIFIED` and overall status as `DEGRADED` until a separate release acceptance proves the deployed runtime. Passing CI alone must never flip this gate.

Cloudflare read-only evidence queries the R2 List Buckets endpoint twice with explicit `cf-r2-jurisdiction: default` and `cf-r2-jurisdiction: eu` request headers. Each returned bucket is tagged with the exact request scope; `r2_eu_jurisdiction_ready` is true only when the EU-scoped request returns at least one bucket. A bucket name containing `eu` is never proof of EU jurisdiction. If either scoped response is malformed or unavailable, the Cloudflare evidence is degraded/unavailable rather than guessing.

## First Preview account bootstrap

The current Preview D1 contains zero user rows and zero organizations. A first organization cannot be created until the initial platform Gérante account exists.

Before the first account is created, provision a one-time `BOOTSTRAP_TOKEN` secret on the API Preview Worker `prochelia-api-preview`. The Pages BFF routes `/api/auth/bootstrap` and `/api/organizations` to that API Preview Worker; only `/api/nexus-supra/*` is routed to the dedicated `belybuz-nexus-supra-preview` Worker. Then use the existing `POST /api/auth/bootstrap` route once with an operator-controlled request and the token in the Authorization header. The route creates the first active Gérante user only while the users table is empty; it cannot be reused afterwards. Do not send the token or the initial password through chat or a PR. Sign in with that account, then use `POST /api/organizations` to atomically create the first organization and OWNER membership.

The bootstrap token is separate from the NEXUS read-only connector tokens. If it is not configured on `prochelia-api-preview`, the API returns `BOOTSTRAP_NOT_CONFIGURED` and no account is created. Keep the token out of the NEXUS Worker and out of the frontend bundle.

## Pages BFF to dedicated NEXUS Worker binding

The frontend Pages BFF exposes the browser path `/api/nexus-supra/*` and forwards it only through the dedicated `NEXUS_SUPRA` Service Binding, rewriting it to the Worker route `/agents/nexus-supra/*`. The BFF preserves the session cookie, organization selector, and browser Origin for the NEXUS Worker to revalidate. Missing or malformed binding returns 503; redirects are blocked; there is no global-fetch fallback.

Pages Preview must have two distinct Service Bindings:
- `PROCHELIA_API` → `prochelia-api-preview` (existing API Preview binding, fail_open=false).
- `NEXUS_SUPRA` → `belybuz-nexus-supra-preview` (dedicated NEXUS Preview Worker, fail_open=false).

The `NEXUS_SUPRA` binding cannot be completed until the dedicated Worker has been deployed through the guarded manual workflow. The last verified Cloudflare inventory did not contain that Worker, and the binding was not yet present. Do not point the binding at Production or at the general API Worker. Configure this binding in the Preview Pages environment only after the Worker exists, then run authenticated BFF-to-Worker smoke tests. Production Pages remains locked.

## Connector secrets — read-only only

Set `NEXUS_CLOUDFLARE_READ_TOKEN` as a GitHub Actions Environment secret in the protected `nexus-supra-preview` environment for the read-only R2 jurisdiction preflight; it may also be installed as a Worker secret after deployment for evidence collection. Set `NEXUS_CLOUDFLARE_PREVIEW_DEPLOY_TOKEN` as a separate GitHub Actions Environment secret for the one-time Wrangler deployment. This deploy token must be restricted to the single BELYBUZ Cloudflare account and the minimum Workers Scripts deployment permissions required by Wrangler; it must not include Production D1/R2 data access, account administration, billing, DNS, or unrelated zones. Never reuse the read-only token as a deploy token. Set the other connector credentials as Worker secrets only after the Preview Worker exists. Do not commit secret values, put them in PR comments, or paste them into chat.

| Worker secret / variable | Purpose | Minimum authority |
|---|---|---|
| `NEXUS_GITHUB_READ_TOKEN` | Read open pull requests and recent Actions runs from `rzem92-png/prochelia-api` and `rzem92-png/-prochelia` | Read-only repository metadata / pull requests and Actions read; no contents write, issues write, workflow write, administration, or deployment |
| `NEXUS_CLOUDFLARE_READ_TOKEN` | Read-only evidence collection and exact R2 EU jurisdiction preflight | Read-only Workers Scripts, D1, and R2 permissions for the single BELYBUZ account |
| `NEXUS_CLOUDFLARE_PREVIEW_DEPLOY_TOKEN` | Deploy only `belybuz-nexus-supra-preview` from the protected manual workflow | Separate deployment token scoped to the single BELYBUZ account and minimum Workers Scripts deployment permissions; no billing, DNS, unrelated zones, Production data access, or account administration |
| `NEXUS_CLOUDFLARE_ACCOUNT_ID` | Account identifier paired with the read-only Cloudflare token | Identifier, not a credential |
| `NEXUS_STRIPE_TEST_READ_KEY` | Read the Stripe account context | Restricted TEST key only (`rk_test_`) with read access to the required account endpoint; never a secret key, live key, write permission, transfer, payout, refund, or payment capability |

If any connector secret is absent or rejected, its status remains `NOT_CONNECTED` or `DEGRADED`. Do not replace missing permissions with broad account-wide tokens.

## Cloudflare Pages and API Preview integration audit — 10 December 2026
The latest Cloudflare Pages Preview deployment for project `prochelia` is `1b055c3d`, built successfully from frontend commit `f19d4f02eba7fa231f81288fba1a7358c9fc8927`; its URL is `https://1b055c3d.prochelia.pages.dev` and it also has alias `https://belybuz-nexus-dashboard-tena.prochelia.pages.dev`. The Pages Preview environment currently has only the `PROCHELIA_API` Service Binding to `prochelia-api-preview`; no `NEXUS_SUPRA` Service Binding exists. Its `PROCHELIA_TRUSTED_API_ORIGIN` and `SUPRA_API_ORIGIN` variables are empty. The dedicated Worker `belybuz-nexus-supra-preview` returns Cloudflare 404 (not deployed).

The existing `prochelia-api-preview` Worker has `APP_ENV=preview`, D1 bound to the expected EU Preview database, but its `BACKUP_BUCKET` binding still points to the historical `prochelia-preview-backups-eu-v2` rather than the canonical BELYBUZ bucket. Its `PROCHELIA_COMMIT_SHA` is stale (`a952796ad23fbc6adbe75392c3a7a10bbe3a71e5`). Its current CORS origin list does not include the latest Pages deployment URL or its alias. These are read-only observations; no Worker or Pages settings were changed.

Release consequence: do not claim the NEXUS dashboard integration is complete. First complete and validate the Preview backup/restore prerequisite, deploy the dedicated NEXUS Preview Worker through the guarded workflow, then configure the Pages Preview `NEXUS_SUPRA` binding and exact required origins/variables. Re-run authenticated BFF-to-Worker tests for OWNER, non-OWNER, missing/revoked membership and cross-tenant access. Keep Production Pages and Production Workers untouched.

## Preview release sequence

1. Review and integrate the clean dependency chain in order: #870 → #871 → #872 → #873 → #874 → #875 → #876 → #877 → #879 → #880 → #884 → #885 → #886 → #887. Do not merge a dependent branch independently. #878 is closed as a duplicate; its Origin guard is included in #876.
2. Confirm exact-head V7, Worker build, NEXUS Agent unit tests, two-tenant Workers runtime acceptance, and the NEXUS Worker dry-run.
3. Verify that the Preview backup/restore evidence is current and the D1 Preview still matches the expected ID and EU jurisdiction.
**Restore-target blocker verified read-only on 10 December 2026:** the configured isolated restore D1 `prochelia-r2-restore-validation-2026-11-18` (`6b9a2659-53b7-499a-a53c-eeae64166508`) is not empty: it currently has 93 tables, 23 migration records, and ends at `0022_supra_persisted_approvals.sql`. The current Preview D1 has 96 tables and 24 migration records, ending at `0023_organization_membership_foundation.sql`. Both returned zero foreign-key violations, but that does not make the older restore target current. The isolated-restore workflow correctly refuses a non-empty target, so it cannot complete against this existing database. Provision a new empty D1 database in the EU jurisdiction with a name matching `belybuz-restore-validation-YYYYMMDD`; record its UUID. The isolated-restore workflow now requires both values as explicit dispatch inputs, verifies the exact name/UUID/EU identity, refuses the Preview and Production database IDs, and checks that the target has no user tables before any remote write. Do not drop, clear, overwrite, or repurpose the existing validation database.

4. Before deployment, the workflow requires `NEXUS_CLOUDFLARE_READ_TOKEN` and performs a read-only GET of the canonical bucket `belybuz-preview-backups-eu` with `cf-r2-jurisdiction: eu`; it refuses deployment unless Cloudflare returns that exact bucket with `jurisdiction=eu`. The 10 December 2026 read-only inventory confirmed that the bucket exists in `EEUR`, but its object listing was empty. Therefore no encrypted backup or restore is currently evidenced by that inventory. A successful encrypted backup upload, checksum verification, download/decryption, and isolated D1 restore must be completed and reviewed before authorizing deployment.
5. Deploy only through `.github/workflows/deploy-nexus-supra-preview.yml`, from `main`, with the exact confirmation `DEPLOY_NEXUS_SUPRA_PREVIEW_ONLY` and the run ID of a successful manual `.github/workflows/restore-preview-r2-backup-isolated-test.yml` execution from `main` completed within the last 7 days. The deployment gate verifies the workflow path, manual event, successful conclusion, age, and exact `head_sha` equality with the deployment commit; restore evidence from an older code revision is rejected. It deploys only the dedicated Preview Worker and does not apply D1 SQL migrations.
6. Run authenticated Preview smoke tests for OWNER, non-OWNER, missing membership, cross-tenant selector, revoked membership, status, evidence, and reasoning.
7. Only after the deployed runtime acceptance is recorded may the tenant-isolation release gate be reconsidered. Do not declare the Agent healthy from CI alone.

## Explicitly out of scope

- No Production Worker or Pages deployment.
- No Production D1/R2 access or migrations.
- No Stripe Live, Connect onboarding mutation, payment, refund, transfer, payout, or bank-account action.
- No autonomous GitHub merge, issue mutation, branch protection change, secret management, or Cloudflare deployment.
- No customer personal data in reasoning prompts or connector snapshots.

Future write-capable tools must be separate, least-privilege capabilities with tenant-scoped authorization, a human approval ledger, immutable audit records, idempotency, rate limits, and a kill switch. They are not part of this Preview tranche.


## BELYBUZ consolidated release status — 10 December 2026 (latest review)

The current API review chain is now:
- **#893** — canonical Preview R2 EU bucket, privacy gates, encrypted backup/isolated restore safeguards; Draft, unmerged.
- **#895** — successor Cyber Shield integration on top of #893, using migration `0024_nexus_cyber_shield.sql`; Draft, unmerged.
- Historical #889 (backup workflow) and #890 (initial Cyber Shield migration numbered 0023) are reference-only and must not be merged independently. Migration 0023 is already owned by the organization-membership foundation.

The latest code-bearing #895 HEAD reviewed on 10 December before this documentation-only follow-up is `f30f0d4cb50dc67dc317dd23f4694e563f3fcd63`. V7 security, canonical Preview migration, tenant migration SQL, Worker build, tenant runtime isolation and NEXUS Preview validation all completed successfully on that HEAD. The NEXUS workflow's deployment job is skipped for PR validation by design. A later push-trigger correction ensures changes to `src/cyber-shield.js` and `migrations-preview-canonical/**` also trigger the main-branch V7 suite.

Cyber Shield is an opt-in API capability only. `CYBER_SHIELD_ENABLED` remains unset, `CYBER_SHIELD_HASH_KEY` has not been installed, migration 0024 has not been applied remotely, and no block enforcement is active. Its Cyber Shield management endpoint requires an authenticated platform GERANTE/ADMIN role; the current implementation does not check organization OWNER membership or the NEXUS Agent `nexus:execute` permission on this route. Those NEXUS Agent authorization gates must not be described as Cyber Shield route controls. The implementation stores keyed HMAC IP digests (pseudonymous personal data, not anonymous data), never stores raw IPs, rejects spoofable `X-Forwarded-For`, limits temporary blocks to 5–1440 minutes, and batches block/audit writes atomically. The current schema has no event-retention expiry field or automated purge for expired/revoked block rows or security events. Formal retention periods, automated purge/anonymization, HMAC-key rotation and legacy-digest handling, appeal, monitoring and legal review remain required before any activation.

### Cyber Shield data lifecycle — implementation design gate

The current migration stores one `ip_hash` per block and event, with no HMAC key identifier. Because the raw IP is deliberately discarded, existing digests cannot be recomputed under a replacement key. Rotating `CYBER_SHIELD_HASH_KEY` without a transition plan would make existing active blocks unmatchable by enforcement while leaving their pseudonymous rows in D1. A future rotation design must therefore define an explicit key-version model and a bounded overlap/revocation process; it must not claim that old digests can be re-hashed. Any transition must preserve the ability to revoke active blocks and must not silently extend their lifetime.

Before implementing purge, the controller must approve a documented retention schedule by record category and purpose. At minimum, the schedule must distinguish active blocks (whose operational expiry is already explicit), expired/revoked block records, security-event audit records, and any records subject to a legal hold or incident investigation. The implementation must use those approved values as explicit configuration or versioned policy—not hard-coded guessed periods—and must fail closed for destructive purge when policy configuration is missing or invalid. Purge must be bounded, idempotent, observable, tenant-independent only where the data is genuinely platform-scoped, and tested against legal holds, expiry boundaries, revocation, and concurrent writes. A deletion/anonymization report must avoid retaining the same identifiers it is meant to remove.

No purge or key-rotation job is currently implemented or scheduled for these tables. Do not activate Cyber Shield until the retention schedule, lawful-purpose/legal-hold rules, key lifecycle, appeal path, and automated cleanup acceptance tests have been reviewed by the controller and privacy/legal owner.

The canonical R2 bucket configuration is now aligned in the reviewed Preview deployment generator to `belybuz-preview-backups-eu` (EU). The Preview Worker build verifies this binding, and the guarded deployment workflow checks the bucket's EU jurisdiction and absence of public `r2.dev`/custom domains before a Worker deployment. This is a code/configuration validation only: the deployed `prochelia-api-preview` binding has not yet been changed, and no upload/restore has been run.

### Exact next gates
1. Provision a **new empty EU D1 restore target** with the required `belybuz-restore-validation-YYYYMMDD` name and record its UUID. Do not reuse the populated November restore database.
2. Confirm the dedicated R2 S3 access key, secret key and backup encryption key are present in GitHub Actions secrets; do not expose them in logs or chat.
3. Run the manually confirmed Preview-to-R2 backup workflow from `main`, then independently verify its encrypted object key, checksum and local round-trip checks.
4. Run the isolated restore workflow against the newly created empty target; retain its successful Actions run ID and exact `main` SHA.
5. Only then consider the separately confirmed NEXUS Preview deployment workflow, which requires a successful restore run on the exact same `main` commit within 7 days.
6. After the dedicated Worker exists, configure the Pages Preview `NEXUS_SUPRA` Service Binding and run authenticated OWNER/non-OWNER, missing/revoked membership and cross-tenant acceptance tests.

**No step above is authorized by CI success alone.** No branch has been merged, no D1 database has been created or modified, no R2 object has been uploaded, no migration has been run remotely, no Worker/Pages deployment has occurred, and Production/Stripe Live remain NO-GO.


### Cyber Shield edge-IP metadata — fail-open review finding

A further code review of `src/cyber-shield.js` and `tests/cyber-shield.test.mjs` found that enforcement currently treats a missing **or malformed** `CF-Connecting-IP` value as a successful no-op. The tests explicitly encode this behavior for non-canonical IPv4 and malformed IPv6 values. It correctly avoids trusting `X-Forwarded-For`, but it also means that when the feature flag is enabled, a malformed edge-IP value bypasses the block lookup instead of producing an observable degraded/fail-closed result.

This is not evidence that an external client can forge Cloudflare's edge header; it is a resilience and deployment-contract gap. Before enabling Cyber Shield, establish the exact request paths on which Cloudflare guarantees `CF-Connecting-IP` (including Pages-to-Worker/service-binding paths), distinguish an intentionally absent header from a present-but-invalid value, and choose/test the required behavior. A present-but-invalid trusted-edge value should not silently be treated as an ordinary unblocked client. Any stricter behavior must be integration-tested against real Preview ingress and internal service-binding traffic to avoid blocking legitimate requests. Keep the feature disabled until that contract and its regression tests are approved.

No code behavior was changed by this finding. The current fail-open behavior remains documented as a pre-activation blocker; do not infer that the Cyber Shield is ready for activation from passing CI.


### Existing application-level backup retention — separate unresolved finding

A review of the API's existing scheduled backup path in `src/index.js` found a second backup mechanism distinct from the manual D1-export-to-R2-EU workflow above. The Worker `scheduled()` handler calls `runNationalBackup(env, 'AUTOMATIC')` on its configured daily/weekly cron expressions. That routine writes encrypted logical-table objects through `env.BACKUP_BUCKET.put()` and records metadata in `backup_runs` / `backup_objects`.

The read-only `GET /api/system/backups` status currently advertises `retentionDays: 90`, but the reviewed `src/index.js` contains no matching age-based object deletion, `BACKUP_BUCKET.delete()`, or backup-record cleanup path. Therefore 90 days is presently a reported value, not verified enforcement. This is a separate lifecycle from the dedicated manual Preview D1 SQL backup workflow and must not be conflated with it.

Before enabling or representing this automatic backup feature as retention-compliant, define and approve its purpose, covered data categories, retention period and legal-hold exceptions; implement bounded, observable and idempotent deletion of both R2 objects and associated D1 metadata; and test partial failures, orphan objects, concurrent backup runs and legal holds. Do not silently adopt the displayed 90-day value as an approved retention policy. Also verify the deployed Worker bucket binding before any execution: the last observed Preview binding still referenced the historical bucket name, not the canonical dedicated EU bucket. No scheduled backup was triggered or changed during this review.


### Existing logical backup consistency — unresolved restore-integrity finding

A further read-only review of `runNationalBackup()` found two consistency limitations in the application-level logical backup path:

- The routine enumerates tables and reads each one using independent `SELECT ... LIMIT 500 OFFSET ...` queries. There is no explicit D1 snapshot/transaction boundary spanning the export. Concurrent inserts, updates or deletes can therefore make different tables or pages represent different points in time; offset pagination can also shift rows while the export is in progress. A completed status and per-object checksum prove that uploaded objects match the bytes produced, not that the collection is a transactionally consistent database snapshot.
- The routine creates its `backup_runs` row before enumerating tables and inserts `backup_objects` rows as it uploads. Since those metadata tables are themselves included in the alphabetical table export, the backup can capture its own run as still `RUNNING` and capture the `backup_objects` table before the current run's object records have been inserted. The exported metadata therefore does not describe the completed backup's final object set.

Before relying on this mechanism for recovery, define a consistent export strategy (for example, a supported snapshot/export primitive or a controlled quiescence/versioning approach), explicitly exclude operational backup metadata from the payload or write a separate final manifest after completion, and test restore completeness under concurrent writes and partial failures. Do not treat the current `COMPLETED` status or object checksums as proof of point-in-time consistency. No backup was executed and no runtime behavior was changed during this review.


### Payment route dispatch and disabled-provider wallet mutation — unresolved security/ledger finding

A static call-site review of `src/index.js` at this branch head found that payment handler functions are defined (`paymentOnboard`, `paymentStatus`, `createMissionPayment`, `finalizeMissionPayment`, `payoutRequest`, and `paymentWebhook`), and the API information response advertises payment paths. However, the reviewed source contains no call sites dispatching those handler functions from the request router. The route names in `/api/info` therefore must not be treated as evidence that the payment endpoints are reachable or operational. Verify the complete router and add exact-route tests for every advertised payment path before claiming API coverage.

A second issue exists in the handlers themselves if/when they are wired: `paymentsConfigured(env)` intentionally always returns `false`, but `payoutRequest()` does not reject on that condition before reserving funds. If an account row is marked `payouts_enabled=1`, the handler can reserve/debit the user's internal available wallet balance and create a pending payout even though no reviewed PSP adapter can execute the payout. Similarly, `paymentOnboard()` creates a local payment-account row and `paymentStatus()` can create a wallet as a side effect. These local writes are not actual money movement, but they must be explicitly labelled and governed as provisional records; payout reservation must remain disabled until a real adapter and settlement/reversal lifecycle are validated.

Before enabling any payment route: (1) decide which routes are intentionally exposed versus intentionally unavailable; (2) add router-level tests proving method, authentication, role, tenant ownership and disabled-provider behavior; (3) make every payout path fail before wallet reservation when no approved PSP capability is available; (4) validate atomic reservation, cancellation/reversal, reconciliation and idempotency under concurrency; and (5) preserve the absolute Production/Stripe Live NO-GO. This is a static source review only; no payment handler was invoked and no financial record was changed.
