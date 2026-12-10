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
**Tenant bootstrap blocker verified read-only on 10 December 2026:** the live Preview D1 has 24 canonical migrations through `0023_organization_membership_foundation.sql`, but `users`, `organizations`, and `organization_memberships` each contain zero rows. The bootstrap routes are present in source and locally tested, but no real authenticated multi-tenant Preview E2E can pass until the one-time GERANTE bootstrap and first organization/OWNER membership are performed under the approved guarded Preview procedure. Do not create test users or customer records in Production.
**Restore-target blocker verified read-only on 10 December 2026:** the configured isolated restore D1 `prochelia-r2-restore-validation-2026-11-18` (`6b9a2659-53b7-499a-a53c-eeae64166508`) is not empty: it currently has 93 tables, 23 migration records, and ends at `0022_supra_persisted_approvals.sql`. The current Preview D1 has 96 tables and 24 migration records, ending at `0023_organization_membership_foundation.sql`. Both returned zero foreign-key violations, but that does not make the older restore target current. The isolated-restore workflow correctly refuses a non-empty target, so it cannot complete against this existing database. Provision a new empty D1 database in the EU jurisdiction with a name matching `belybuz-restore-validation-YYYYMMDD`; record its UUID. The isolated-restore workflow now requires both values as explicit dispatch inputs, verifies the exact name/UUID/EU identity, refuses the Preview and Production database IDs, and checks that the target has no user tables before any remote write. Do not drop, clear, overwrite, or repurpose the existing validation database.
**Second historical restore target also checked read-only on 10 December 2026:** `prochelia-r2-restore-validation-2026-11` (`3caebbc6-982a-4562-96a7-e509185e9e9a`) is also populated: 94 tables (including `d1_migrations`), 57 indexes, 12 triggers and 23 migration records through `0022_supra_persisted_approvals.sql`. Do not reuse, clear, overwrite or drop this database either. Cloudflare D1 list metadata reported `num_tables=0` for these resources, so the operational inventory must use read-only `sqlite_master` and `d1_migrations` queries rather than trusting that metadata field alone.

4. Before deployment, the workflow requires `NEXUS_CLOUDFLARE_READ_TOKEN` and performs a read-only GET of the canonical bucket `belybuz-preview-backups-eu` with `cf-r2-jurisdiction: eu`; it refuses deployment unless Cloudflare returns that exact bucket with `jurisdiction=eu`. The 10 December 2026 read-only inventory confirmed that the bucket exists in `EEUR`, but its object listing was empty.

**R2 jurisdiction-scoping note:** Cloudflare's R2 List Buckets API defaults to the `default` jurisdiction when the `cf-r2-jurisdiction` header is omitted. A default-scope list must never be used to claim that an EU bucket is absent. Verify the canonical bucket and its objects using explicit `cf-r2-jurisdiction: eu` requests; the EU-scoped bucket lookup and object inventory are separate checks. Therefore no encrypted backup or restore is currently evidenced by that inventory. A successful encrypted backup upload, checksum verification, download/decryption, and isolated D1 restore must be completed and reviewed before authorizing deployment.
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

The latest #895 exact HEAD reviewed on 10 December is `8b126765f869241c8b16bc00591f77ae4992433c`. V7 security, canonical Preview migration, tenant migration SQL, Worker build, tenant runtime isolation and NEXUS Preview validation all completed successfully on that HEAD. The NEXUS workflow's deployment job is skipped for PR validation by design. A later push-trigger correction ensures changes to `src/cyber-shield.js` and `migrations-preview-canonical/**` also trigger the main-branch V7 suite.

Cyber Shield is an opt-in API capability only. `CYBER_SHIELD_ENABLED` remains unset, `CYBER_SHIELD_HASH_KEY` has not been installed, migration 0024 has not been applied remotely, and no block enforcement is active. Its management endpoint requires a platform GERANTE/ADMIN role and an active organization OWNER membership with `nexus:execute` for the NEXUS Agent; those are separate authorization gates. The implementation uses a temporary HMAC digest, never stores raw IPs, rejects spoofable `X-Forwarded-For`, limits temporary blocks to 5–1440 minutes, and batches block/audit writes atomically. Formal retention, purge, appeal, monitoring and legal review remain required before any activation.

The canonical R2 bucket configuration is now aligned in the reviewed Preview deployment generator to `belybuz-preview-backups-eu` (EU). The Preview Worker build verifies this binding, and the guarded deployment workflow checks the bucket's EU jurisdiction and absence of public `r2.dev`/custom domains before a Worker deployment. This is a code/configuration validation only: the deployed `prochelia-api-preview` binding has not yet been changed, and no upload/restore has been run.

### Exact next gates
1. Provision a **new empty EU D1 restore target** with the required `belybuz-restore-validation-YYYYMMDD` name and record its UUID. Do not reuse the populated November restore database.
2. Confirm the dedicated R2 S3 access key, secret key and backup encryption key are present in GitHub Actions secrets; do not expose them in logs or chat.
3. Run the manually confirmed Preview-to-R2 backup workflow from `main`, then independently verify its encrypted object key, checksum and local round-trip checks.
4. Run the isolated restore workflow against the newly created empty target; retain its successful Actions run ID and exact `main` SHA.
5. Only then consider the separately confirmed NEXUS Preview deployment workflow, which requires a successful restore run on the exact same `main` commit within 7 days.
6. After the dedicated Worker exists, configure the Pages Preview `NEXUS_SUPRA` Service Binding and run authenticated OWNER/non-OWNER, missing/revoked membership and cross-tenant acceptance tests.

**No step above is authorized by CI success alone.** No branch has been merged, no D1 database has been created or modified, no R2 object has been uploaded, no migration has been run remotely, no Worker/Pages deployment has occurred, and Production/Stripe Live remain NO-GO.

## Cloudflare deployment snapshot — 10 December 2026, 18:34 UTC

Read-only verification against the Cloudflare account confirms the following operational state:

- Pages project `prochelia` has production deployments disabled at the project source configuration. Its latest Preview deployment is `99f1ced8`, built successfully from frontend branch `belybuz/preview-inert-shell-20261210`, commit `39c3b87b4e3fee46803f67bef8cfd8754bcf506e`. The deployed artifact is the inert Preview shell; it is not the functional application.
- The Pages Preview environment exposes only the `PROCHELIA_API` Service Binding, targeting `prochelia-api-preview`. No `NEXUS_SUPRA` Service Binding is configured. The Preview variables `PROCHELIA_TRUSTED_API_ORIGIN` and `SUPRA_API_ORIGIN` are empty. Therefore the NEXUS dashboard's BFF calls cannot reach the dedicated Agent and must continue to fail closed with 503.
- Cloudflare's Worker inventory returned no deployed Worker named `belybuz-nexus-supra-preview`. The guarded deployment prerequisite remains unmet; do not create a Pages binding to a missing Worker or redirect it to the general API.
- The deployed `prochelia-api-preview` Worker inventory shows its active deployment was created on 18 November 2026, rather than from the current December PR head. Its deployed resource bindings include Preview D1 and an R2 bucket binding. This is not proof that the current PR source or its migrations are deployed remotely.
- The Worker secrets inventory endpoint returned an empty list for `prochelia-api-preview`. Do not assume backup encryption or connector credentials are installed from repository configuration alone; verify required secret presence through the protected deployment workflow without disclosing values.
- No Cloudflare Pages or Worker settings were changed during this audit. No Worker deployment, Pages configuration mutation, D1 write, R2 upload, migration, or production action was performed.

### Immediate release consequence

The frontend Preview shell is deployed and intentionally inert. The API Preview Worker is deployed from an older release. The dedicated NEXUS Preview Worker is absent, and the Pages Preview NEXUS binding is absent. Before functional Preview activation, reconcile the API Worker deployment with a reviewed main-branch commit, complete the encrypted backup and isolated restore gates, deploy the dedicated NEXUS Preview Worker through its guarded workflow, then configure the Pages Preview Service Binding and run the authenticated end-to-end acceptance suite. Production remains NO-GO.

## R2 jurisdiction and object inventory follow-up — 10 December 2026

A further read-only Cloudflare API check returned the following for the legacy bucket `prochelia-preview-backups-eu`: `jurisdiction=default`, `location=WEUR`. Its default-scoped object listing contains encrypted `.sql.gpg` objects and adjacent `.sha256` files, with the newest returned object dated 16 November 2026. This is historical backup evidence only; it is not evidence of a current backup of the latest Preview D1, and the bucket's name does not make it an EU-jurisdiction bucket.

The connector's read-only request surface does not allow an explicit `cf-r2-jurisdiction: eu` request header. Therefore this follow-up cannot independently enumerate or disprove the existence of a separate EU-scoped bucket. The guarded GitHub Actions preflight, which sends the explicit EU header, remains the required authority for EU bucket identity and object operations. Do not substitute the legacy default-jurisdiction bucket or infer EU residency from its name or WEUR location.

The dedicated `belybuz-preview-backups-eu` bucket was not found by the default-scoped bucket lookup. Its EU-scoped existence and contents remain unverified in this audit. The workflow must continue to refuse deployment unless its explicit EU-jurisdiction GET succeeds and a recent encrypted backup plus isolated restore are independently validated.

## Exact-head CI evidence — 10 December 2026, 18:38 UTC

Commit `2a50c8e34a17f927b678ab6b9dd54a2efede08f5` (PR #910 head) completed the following pull-request checks:

- `BELYBUZ NEXUS tenant Workers runtime isolation`, run `48618583534`: SUCCESS. Exact-head checkout passed; NEXUS security/behavior tests passed; the R2 jurisdiction evidence unit tests passed; real two-tenant Workers runtime acceptance passed; isolated NEXUS Preview Worker dry-run build passed. No deployment was performed.
- `PROCHÉLIA migration SQL tests`, run `48618583028`: SUCCESS.
- `BELYBUZ tenant migration exact-head tests`, run `48618583066`: SUCCESS.

These results validate the tests and dry-run build at this exact PR commit only. They do not prove that the dedicated NEXUS Worker is deployed, that Cloudflare Pages has its NEXUS service binding, that an EU R2 backup/restore has completed, or that production is ready. PR #910 remains Draft and unmerged.



## Exact-head CI evidence — PR #910, commit 94e64a85a16ec62c4464ce712f08e43b63d252da

The migration-chain correction and payment-schema verification were validated on this exact PR head. All four relevant pull-request workflows completed successfully:

- `BELYBUZ canonical Preview migration exact-head validation`, run `48620261866`: SUCCESS. The job checked out the exact PR head, applied all 27 canonical migrations to isolated SQLite, ran the Preview migration workflow contract tests, and completed without contacting or writing to remote D1.
- `BELYBUZ NEXUS tenant Workers runtime isolation`, run `48620261933`: SUCCESS. Agent security/behavior tests, jurisdiction evidence tests, two-tenant Workers runtime acceptance and isolated Worker dry-run build passed. No deployment was performed.
- `V7 security regression tests`, run `48620261879`: SUCCESS, including both the full V7 suite and exact-head suite.
- `PROCHÉLIA migration SQL tests`, run `48620261961`: SUCCESS, including isolated SQLite migration and payment-ledger invariant validation.

The corrected workflow now expects the exact reviewed migration registry and verifies the selected payment runtime tables, indexes and immutable-ledger triggers after a remote Preview migration. That remote migration workflow remains manually gated and was **not dispatched**. These CI results validate local/isolated tests and workflow contracts only; they do not prove Preview D1 has been migrated, an R2 backup/restore has succeeded, or any Worker/Pages deployment is current.

PR #910 remains Draft and unmerged. No remote D1 write, R2 upload, migration, Worker/Pages deployment, production payment activation or production release was performed. Production remains NO-GO.


## Preview D1 baseline integrity pin — PR #910

The 24-entry migration baseline guard now requires the reviewed SQL-definition inventory, not merely a minimum set of table names. It excludes Cloudflare's internal `_cf_KV` and SQLite internal objects, then requires exactly 170 schema objects and SHA-256 `56cabcfc318cc6760b8966a53025edce5ce29fffca5a10531aa5204811bbe948`. This fingerprint covers the complete `sqlite_master` SQL definitions for the reviewed 0000–0023 baseline, including columns, constraints, indexes and triggers. A mismatched object count or fingerprint fails closed before migration.

The new contract assertions were added to `tests/preview-migration-workflow.test.mjs`. They are awaiting a fresh exact-head CI result on the fingerprint change. The manually gated remote migration workflow has not been dispatched; no Preview D1 read/write or R2 operation was initiated by this code change.


The first run of the fingerprint contract assertion exposed only a stale expected success-message string in the test. The assertion has been updated to the new exact-fingerprint message in commit `ff06be9172e2d4cc38ab97c02d0d0d05f61d8820`; a fresh exact-head CI run is required before this gate is considered validated.


## Cyber Shield integration into the canonical Preview chain — staged change

The Cyber Shield feature from the separate 0024 workstream is now being reconciled on top of the validated PR #910 stack without merging or retargeting the existing PRs. The integration branch adds:

- canonical migration `0024_nexus_cyber_shield.sql`, between tenant foundation `0023` and master/payment migrations `0025`–`0027`;
- keyed HMAC-SHA-256 IP digests only (raw IP values are not persisted), with the trusted `CF-Connecting-IP` source and no `X-Forwarded-For` fallback;
- bounded temporary blocks, self-block protection, administrator-only management, and append-only security-event recording;
- an explicit `CYBER_SHIELD_ENABLED=true` opt-in gate. With the flag unset, enforcement is inert. The management endpoint remains unavailable until explicitly enabled and correctly configured;
- router dispatch in the main API, restricted session lookup to the exact management path, and dedicated behavior/router tests;
- exact 28-file migration-chain validation and post-migration checks for both Cyber Shield tables and indexes.

The Preview migration workflow continues to require the exact reviewed empty/baseline/full states, the 170-object baseline fingerprint, D1 identity and EU jurisdiction checks, and encrypted R2 EU backup/restore verification before any remote schema write. The workflow is manually gated; this integration branch does not run it or activate the feature flag. No remote D1 migration, R2 operation, Worker deployment, or production change is authorized by this code work.

The integration is pending its own Draft PR and exact-head CI. The earlier #910 green CI validates the underlying 27-file stack only; it does not validate this new 28-file Cyber Shield integration.


### Cyber Shield audit-log immutability

The `cyber_security_events` table is protected by two SQLite/D1 triggers: `trg_cyber_security_events_no_update` and `trg_cyber_security_events_no_delete`. Corrections and follow-up actions must be new events; historical audit records cannot be rewritten or removed through ordinary SQL. The canonical Preview migration gate verifies both trigger names, and the SQLite migration test attempts both forbidden operations and checks that the original event remains unchanged.
