# BELYBUZ — Cloudflare R2/D1 and runtime evidence audit

**Audit date:** 2026-11-29  
**Scope:** Read-only Cloudflare inventory, D1 metadata and SELECT-only SQL checks. No resource modified, created, deleted, deployed, uploaded, or migrated.  
**Brand:** BELYBUZ. Historical resource/repository names remain identifiers only.

## 1. D1 direct metadata + SQL readback (current-cycle evidence)

### Preview D1
- Name: `prochelia-preview-eu-2026-11-17`
- UUID: `e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`
- Direct D1 detail API: `jurisdiction=eu`, `num_tables=93`, `file_size=1,183,744`, primary region `EEUR`.
- SELECT-only count from `sqlite_master` excluding SQLite internals and `_cf_KV`: **93 application tables**.
- `d1_migrations` present: **23 rows**, latest `0022_supra_persisted_approvals.sql`.
- `auth_login_rate_limits` exists.
- Tenant foundation tables `tenants`, `tenant_memberships`, `tenant_invitations`, `tenant_session_context`: **absent**.
- No personal/business row contents were read.

### Production D1
- Name: `prochelia-db`
- UUID: `04f52830-ef5a-4f17-a640-42bbc2381bba`
- Direct detail API: `jurisdiction=null`, `num_tables=36`, `file_size=413,696`, primary region `WEUR`.
- SELECT-only application-table count: **36**.
- `d1_migrations`: **absent**.
- `auth_login_rate_limits` and tenant foundation tables: **absent**.
- No personal/business row contents were read.

### Legacy Preview D1 (not the EU Preview binding)
- Name: `prochelia-preview-db`
- UUID: `6adb95e5-e542-4bec-9008-fbea01042305`
- Direct detail API: `jurisdiction=null`, `num_tables=107`, `file_size=1,388,544`, primary region `WEUR`.
- SELECT-only application-table count: **107**.
- `d1_migrations`: **33 rows**, latest `0020_auth_login_rate_limits.sql`.
- `auth_login_rate_limits` exists; tenant foundation tables absent.
- This is a legacy database; do not assume it is a safe or compliant staging environment.

### Fresh isolated restore target
- Name: `prochelia-r2-restore-validation-2026-11-18`
- UUID: `6b9a2659-53b7-499a-a53c-eeae64166508`
- Direct detail API: `jurisdiction=eu`, `num_tables=0`, `file_size=12,288`, region `EEUR`.
- SELECT-only inventory: only Cloudflare internal `_cf_KV`; **0 application tables**.
- No restore has been performed into this target in this cycle.

### Endpoint consistency note
The D1 collection-list response returned `num_tables=0` for databases whose direct detail and SELECT-only inventory report populated schemas. Treat collection metadata as non-authoritative for table counts. Use direct detail + read-only SQL, and retain the discrepancy as an API evidence limitation.

## 2. R2 jurisdiction evidence — P0 / NO-GO

An earlier direct R2 bucket-detail audit on 29 Nov (with the jurisdiction request header) reported `jurisdiction=default` for:
- `prochelia-preview-backups`
- `prochelia-preview-backups-eu`
- `prochelia-preview-backups-eu-locked`
- `prochelia-production-backups-eu`

The `WEUR` location hint and EU-style names are not equivalent to an EU jurisdiction guarantee. The `-locked` bucket previously returned no objects and no lock rules.

**This cycle's Cloudflare connector does not expose request headers on its API request wrapper.** The bucket list therefore returned names only; the prior header-based jurisdiction evidence was not independently repeated in this cycle.

The dedicated target `belybuz-preview-backups-eu-v2` is not present in the current bucket list. No bucket was created.

## 3. Preview provisioning candidate

PR [#516](https://github.com/rzem92-png/prochelia-api/pull/516) aligns the provisioning workflow to `belybuz-preview-backups-eu-v2` and:
- requires manual dispatch on one exact branch and confirmation `CREATE_PREVIEW_R2_EU_ONLY`;
- permits creation only after explicit 404, otherwise fails closed;
- sends the jurisdiction header `eu` on create/readback;
- asserts exact bucket name and `jurisdiction=eu`;
- does not deploy, migrate, or change Production.

Exact-head V7 security regression run **46262971781: PASS**. Previous attempt run **46262878237: FAIL**; the corrected assertion commit passed. No provisioning was run.

## 4. Backup/restore status

- Preview source D1 above is EU-jurisdiction and populated.
- Fresh isolated restore target above is EU-jurisdiction and empty.
- No R2 object in the target bucket was verified in this cycle.
- A complete chain is still missing: identified encrypted object -> SHA-256 evidence -> authorized decrypt -> isolated restore -> SQLite integrity/foreign-key checks -> migration/schema parity -> application-level acceptance.
- The scheduled artifact backup workflow failure root cause was repository checkout missing before Wrangler reads `wrangler.preview-migrations.jsonc` (`ENOENT`). PR [#517](https://github.com/rzem92-png/prochelia-api/pull/517) adds checkout with `persist-credentials=false` and regression tests. V7 run **46262279750: PASS**. The scheduled backup has not been rerun from a merged workflow; no backup was produced by this cycle.

## 5. Cloudflare runtime/Pages evidence

### Workers
Read-only Worker inventory shows:
- `prochelia-api`: latest deployment record **12 Nov 2026 20:50 UTC**.
- `prochelia-api-preview`: latest deployment record **18 Nov 2026 12:24 UTC**.
- `prochelia-api-r2-preprod`: present, last modified 7 Nov.
- `prochelia-api-staging`: **not present**.
- A Worker named `busy-n-api-staging` exists but is unrelated; it is not BELYBUZ API staging.
- The Worker inventory does not contain the `feat-supra-intelligence-governance-v1-prochelia-api` origin referenced by the Pages Production environment.

### Pages
Project `prochelia` remains the historical technical project name:
- Source repository `rzem92-png/-prochelia`, production branch `main`.
- `production_deployments_enabled=false`.
- Preview deployments are enabled for all branches.
- Latest inspected deployment is Preview, branch `rename-brand-belybuz-20261129`, commit `2839213ba57530b6d5acfc6151e458095f531f1c`, URL `https://06bd9977.prochelia.pages.dev`.
- Safe-build PR #122 Preview deployment: commit `a64b7e8a0fafd1df6461e4c294b59af065483698`, URL `https://dd15c8ce.prochelia.pages.dev`.
- Production environment still has a stale `SUPRA_API_ORIGIN` pointing to the Worker absent from the current inventory. Production deployment is disabled, so this is a configuration blocker to resolve before any authorized release.

## 6. Required remediation / gates

1. Human review of PR #516; explicitly authorize Preview-only provisioning.
2. Create/verify a **new** R2 bucket with `jurisdiction=eu`; capture API response and readback.
3. Verify endpoint, binding, and scoped token permissions.
4. Approve a harmless object round-trip, then run encrypted Preview D1 backup and checksum validation.
5. Restore into the empty isolated EU D1; run SQLite integrity, foreign-key, migration, schema, and app checks.
6. Implement/test tenant foundation migration and cross-tenant denial on isolated Preview; do not apply to Production.
7. Provision a separate API staging environment and validate Worker bindings, auth, logs, and E2E.
8. Resolve the stale Supra origin and confirm Pages/Worker routes before any release.
9. Record operator, UTC timestamps, exact IDs, artifact hashes, test reports, reviewers, and residual risks.

## Gates

- R2 EU provisioning: **BLOCKED — explicit human authorization required**.
- Backup upload: **NO-GO — EU-jurisdiction target not provisioned/readback verified**.
- Restore proof: **NO-GO — fresh target remains empty**.
- Tenant isolation: **NO-GO — tenant schema absent in current Preview**.
- Staging/API/auth E2E: **NO-GO — dedicated staging Worker absent**.
- Production privacy/runtime parity: **NO-GO — deployed API is older than candidates**.
- Production: **NO-GO — no release approval, no Production changes, and no financial activation**.


## Refresh — direct D1 and deployment readback (29 Nov 2026, 13:50 CET)

All SQL below was SELECT-only; no personal or business row contents were read.

### Current direct D1 details

| Database | Jurisdiction | Primary region | App tables (excluding SQLite internals and `_cf_KV`) | Migration registry | Auth / tenant foundation |
|---|---|---|---:|---|---|
| `prochelia-preview-eu-2026-11-17` | `eu` | EEUR | 93 | 23 rows; latest `0022_supra_persisted_approvals.sql` | `auth_login_rate_limits` present; tenant tables absent |
| `prochelia-db` (Production) | null | WEUR | 36 | `d1_migrations` absent | login rate table and tenant tables absent |
| `prochelia-preview-db` (legacy Preview) | null | WEUR | 107 | 33 rows; latest `0020_auth_login_rate_limits.sql` | login rate table present; tenant tables absent |
| `prochelia-r2-restore-validation-2026-11-18` | `eu` | EEUR | 0 | none | Empty application schema; only internal `_cf_KV` |

The D1 collection endpoint's `num_tables` field returned zero for populated databases in the same inventory. Direct detail + SELECT-only `sqlite_master` results were consistent with the table counts above. Treat collection table-count metadata as unreliable; use direct detail and read-only SQL for acceptance evidence.

### Cloudflare Workers and Pages

- Worker `prochelia-api`: latest deployment record read back **12 Nov 2026 20:50 UTC**.
- `prochelia-api-preview`: latest deployment record **18 Nov 2026 12:24 UTC**.
- `prochelia-api-r2-preprod`: exists; last modified 7 Nov.
- `prochelia-api-staging`: absent. `busy-n-api-staging` is unrelated and not a BELYBUZ API staging environment.
- Pages project `prochelia` remains technical legacy name, production branch `main`, source repo `rzem92-png/-prochelia`; `production_deployments_enabled=false`, preview branches `all`.
- Latest inspected Pages deployment is Preview: branch `rename-brand-belybuz-20261129`, commit `2839213ba57530b6d5acfc6151e458095f531f1c`, URL `https://06bd9977.prochelia.pages.dev`.
- Safe Pages build PR #122 Preview: commit `a64b7e8a0fafd1df6461e4c294b59af065483698`, URL `https://dd15c8ce.prochelia.pages.dev`.
- Production config contains `SUPRA_API_ORIGIN` pointing to a Worker not found in current inventory. Production deploys are disabled; resolve this stale origin before a release.

### R2 connector limitation

This cycle's Cloudflare connector request wrapper does not expose custom request headers. The R2 bucket list returned names but not jurisdiction, so the earlier 29 Nov header-based direct detail evidence (`jurisdiction=default` for the four named legacy buckets) was not independently repeated here. Dedicated target `belybuz-preview-backups-eu-v2` remains absent in the visible bucket list; no bucket was created.

### Backup workflow correction

PR #517 fixes the confirmed scheduled Preview D1 backup failure: missing checkout caused Wrangler to fail reading `wrangler.preview-migrations.jsonc` (`ENOENT`). Exact V7 run **46262279750: PASS**. The workflow fix has not been merged, and the scheduled backup has not been rerun from a merged workflow. No backup was produced this cycle.

### Current GO/NO-GO

- EU R2 bucket provision: BLOCKED, human authorization required.
- Encrypted backup/object integrity: NOT VERIFIED.
- Fresh isolated restore: NO-GO, target remains empty.
- Tenant isolation: NO-GO, Preview tenant foundation tables absent.
- API staging and API/auth E2E: NO-GO, dedicated staging Worker absent.
- Production runtime parity: NO-GO, deployed API is older than the candidate corrections.
- Production and live payments: NO-GO.



## Fresh read-only refresh — 30 Nov 2026, 10:05 CET

### D1 direct schema inventory (SELECT-only; no business rows read)
The fresh sqlite_master query included Cloudflare's internal _cf_KV; subtracting it yields the same application-table counts as the prior audit. The d1_migrations registry was queried only where present.

| Database | App tables | Migration registry | Tenant foundation | Rate-limit tables | Payment tables |
|---|---:|---|---|---|
| Production prochelia-db | 36 | absent | absent | security_rate_limits only | accounting_ledger only |
| Legacy Preview prochelia-preview-db | 107 | 33 entries; latest 0020_auth_login_rate_limits.sql | absent | security_rate_limits, auth_login_rate_limits | payment accounts/transactions, disputes, reconciliation, webhook, payout, wallets, wallet ledger |
| EU Preview prochelia-preview-eu-2026-11-17 | 93 | 23 entries; latest 0022_supra_persisted_approvals.sql | absent | both rate-limit tables | accounting_ledger, wallet/ledger only |

The direct SQL inventories are consistent with the prior count once _cf_KV is excluded. Production still lacks the migration registry and tenant foundation; Preview does not yet have tenant/membership tables either. This is schema evidence only, not migration parity or tenant-isolation proof.

### R2 bucket namespace readback (explicit jurisdiction header)
The connector request supports the jurisdiction header when passed explicitly. Separate same-named buckets were read in eu and default namespaces; all detail, object-list and lock requests were GET-only.

| Requested namespace | Bucket | Returned jurisdiction/location | Objects | Lock rules |
|---|---|---|---:|---|
| EU | prochelia-preview-backups-eu-v2 | eu / EEUR | 6 (3 encrypted SQL artifacts + 3 SHA-256 sidecars; latest 17 Nov 20:51 UTC) | none |
| EU | prochelia-preview-backups-eu | eu / EEUR | 0 | none |
| EU | prochelia-preview-backups-eu-locked | eu / EEUR | 0 | none |
| EU | prochelia-staging-storage | eu / EEUR | 0 | none |
| default | prochelia-production-backups-eu | default / WEUR | 4 (2 encrypted SQL artifacts + 2 SHA-256 sidecars; 9 Nov and 15 Nov) | none |
| default | prochelia-preview-backups | default / WEUR | 0 | none |
| default | prochelia-preview-backups-eu | default / WEUR | 10 (5 encrypted SQL artifacts + 5 sidecars; 8, 13 and 16 Nov) | none |
| default | prochelia-preview-backups-eu-locked | default / WEUR | 0 | none |

All inspected buckets have only the default multipart-abort lifecycle rule (7 days); no object-retention rule was observed. The “locked” buckets returned an empty lock-rules array. The suffix -eu is not proof of EU residency: the Production backup bucket is in the default namespace / WEUR, and no same-name Production bucket was present in the EU list. No object checksum was downloaded/compared, decrypted, restored or application-validated.

The EU Preview backup artifacts are present, but they are stale (17 Nov) and no complete backup→integrity→isolated restore chain is proven. The candidate target belybuz-preview-backups-eu-v2 is still absent; no bucket was created.

### Worker / Pages current state
- Production Worker prochelia-api deployment record: 12 Nov 2026; deployment version has 100% traffic. Current observability config: top-level disabled, persisted invocation logs enabled, 100% sampling, redact_query_string=false.
- Preview Worker prochelia-api-preview remains the older 18 Nov deployment. Dedicated prochelia-api-staging is absent.
- Pages project prochelia: production deployments disabled; Preview latest commit 24be9fc4f9fda61b57d7ad8d0108c30b14e3cc21 on fix/pages-safe-static-build-on-brand-20261130, uses_functions=false. Production config still contains SUPRA_API_ORIGIN host feat-supra-intelligence-governance-v1-prochelia-api.rzem92.workers.dev; latent because Production deployments are disabled.
- Frontend structural-smoke run 46344912656 failed with a GitHub log-storage BlobNotFound; job steps returned empty and log retrieval returned HTTP 404 BlobNotFound. Treat as CI infrastructure failure, not a code conclusion.
- Cloudflare account MFA enforcement and the sole accepted member's MFA remain false (separate human gate #484).

### Gate status
R2 jurisdiction is now freshly verified for the listed namespaces, but Production backup residency is not EU; backup checksum, decryption and restore remain NOT VERIFIED. Tenant foundation, authenticated D1 E2E, frontend real/server-backed integration, runtime privacy, human MFA and all Production release gates remain NO-GO.


## Fresh read-only refresh — 30 Nov 2026, 11:59 CET

This refresh used Cloudflare API GETs and SELECT-only D1 SQL. No secrets, business rows, uploads, migrations, deployment, configuration or permissions were changed.

### D1 direct metadata and table reconciliation

The D1 direct-detail API was read again. The SQL inventory includes Cloudflare internal `_cf_KV`; application-table totals below exclude it.

| Database | Direct jurisdiction | API num_tables | SQL tables incl. _cf_KV | Application tables | Migration registry |
|---|---|---:|---:|---|
| `prochelia-db` (Production) | null | 36 | 37 | absent; no `d1_migrations` |
| `prochelia-preview-db` (legacy Preview) | null | 107 | 108 | 33 entries; latest `0020_auth_login_rate_limits.sql` |
| `prochelia-preview-eu-2026-11-17` (EU Preview) | eu | 93 | 94 | 23 entries; latest `0022_supra_persisted_approvals.sql` |
| `prochelia-r2-restore-validation-2026-11-18` | eu | 0 | 1 | absent; only internal `_cf_KV` |

Direct schema reads confirm the Production migration registry, tenant foundation, and `auth_login_rate_limits` are absent. Legacy and EU Preview have `d1_migrations` and login-rate-limit tables but still lack `tenants`, `tenant_memberships`, `tenant_invitations`, and `tenant_session_context`. The restore target remains empty of application schema. The collection endpoint's table-count metadata remains inconsistent with direct detail/SQL, so the latter is the evidence source.

### R2 direct detail and object-list limitation

GET bucket detail returned `location=WEUR` for all four currently listed buckets:
- `prochelia-preview-backups`
- `prochelia-preview-backups-eu`
- `prochelia-preview-backups-eu-locked`
- `prochelia-production-backups-eu`

A no-custom-header object-list GET returned zero objects for each. **This is not an authoritative empty-bucket result**: the Cloudflare connector used in this cycle cannot send the required `cf-r2-jurisdiction: eu` header. Jurisdiction-specific object listing and lock-rule readback were not revalidated. Prior 29 Nov header-based evidence in this document remains the last evidence for the separate EU/default namespaces. The Production backup bucket's direct detail remains `WEUR`; no current evidence establishes EU jurisdiction for Production backups.

### Worker inventory and runtime configuration

Current account inventory has nine Workers; the dedicated `prochelia-api-staging` and `feat-supra-intelligence-governance-v1-prochelia-api` are absent.

- `prochelia-api`: latest deployment record 12 Nov 2026 20:50 UTC. Observability disabled; persisted invocation logs enabled; 100% sampling; query-string redaction disabled.
- `prochelia-api-preview`: latest deployment record 18 Nov 2026 12:24 UTC. Observability enabled; invocation logs disabled; query-string redaction enabled.
- `prochelia-api-r2-preprod`: present; deployment history latest returned 7 Nov.
- `prochelia` legacy Worker: deployment history latest returned 10 Nov.
- Pages Production's `SUPRA_API_ORIGIN` points to the absent feature Worker. A read-only deployments request for that exact name returned 404 `This Worker does not exist on your account`.

### Pages exact current readback

Project `prochelia` remains connected to `rzem92-png/-prochelia`, production branch `main`, all Preview branches enabled, and `production_deployments_enabled=false`.

- Latest Preview: deployment `b8891022`, branch `fix/pages-safe-static-build-on-brand-20261130`, exact commit `24be9fc4f9fda61b57d7ad8d0108c30b14e3cc21`, successful build/deploy at 03:06 UTC, URL `https://b8891022.prochelia.pages.dev`, `uses_functions=false`.
- Canonical Production deployment readback: `cdddc5db`, commit `d31e12a29e50e737736d5fa5847d9f6a712721f5`, 12 Nov 2026. Production deployments remain disabled.
- Preview API origin and Supra origin are blank; Production SUPRA origin is stale/absent as noted above.

### Account MFA evidence

The account member list reports the sole accepted member's `two_factor_authentication_enabled=false`. Account-level enforcement could not be revalidated through the available Cloudflare API schema/connector; the earlier `enforce_twofactor=false` finding remains the last direct evidence. Human MFA gate remains open.

### Updated blockers

- R2 object namespace/jurisdiction header readback: **NOT REVALIDATED this cycle** (connector header limitation).
- Production backup EU jurisdiction: **NOT EVIDENCED**; direct bucket location is WEUR.
- Backup object integrity/encryption/decryption and isolated restore: **NOT VERIFIED**.
- Tenant foundation and tenant authorization: **NO-GO**.
- API staging and authenticated D1/Worker E2E: **NO-GO**.
- Production Worker logging privacy configuration: **BLOCKER**; PR #520 is still draft.
- Supra API origin: **BLOCKER**; configured Worker absent.
- Cloudflare MFA: **HUMAN ACTION REQUIRED**.
- Production and live payments: **NO-GO**.
