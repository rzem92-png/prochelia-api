# BELYBUZ — Release Evidence Gates (living checklist)

**Snapshot:** 2026-11-29  
**Status:** DRAFT / PRODUCTION NO-GO  
**Purpose:** distinguish code/CI evidence from live Preview integration, legal review and human release approval. This is an evidence ledger, not certification.

## Release invariants
- No Production deploy, live PSP/payment/payout/refund, Production D1 migration, destructive action, secret rotation, or irreversible Nexus Supra action without explicit human approval and the relevant protected release gate.
- Fail closed on unknown tenant/session/role/schema, provider configuration, signature/replay status, jurisdiction, restore integrity, or approval state.
- No synthetic test data mixed with real personal or sensitive data.
- Every gate needs owner, evidence URL/commit/deployment, date, scope and expiration/recheck date.

## P0 gates — must be closed before public/production launch

### Identity, tenant and access
- [ ] Canonical D1 migration chain reconciled (prefixes, IDs, checksums, registry, schema); legacy/candidate migrations reviewed for duplicate/conflicting DDL.
- [ ] Isolated backup verified before any Preview migration; migration plan, rollback/recovery and human approval recorded.
- [ ] Tenant/workspace foundation applied only to isolated Preview after approval; actual schema and constraints verified.
- [ ] Server-derived active tenant context; never trust browser tenant IDs.
- [ ] Cross-tenant isolation proven for read/write/list/search/export/background jobs/approval/finance/claims/files; adversarial tenant A/B IDOR tests.
- [ ] Membership lifecycle: invite, accept, role change, revoke, leave, owner recovery, suspension and concurrent bootstrap tested.
- [ ] Session lifecycle: secure cookies, expiry, rotation, logout invalidation, CSRF, Origin/Fetch Metadata and session-context change tests.
- [ ] Account access: enforce 2FA, least privilege, token inventory, branch protection, mandatory independent approvals and immutable workflow actions.

### Cloudflare / deployment / build
- [ ] Pages and Worker branch/environment bindings verified against exact reviewed commit.
- [ ] Preview intentionally configured and runtime smoke proven; latest audit noted Worker Builds previews_enabled=false and no Preview build records.
- [ ] Build scripts/stacked branch dependencies resolved; exact-head build/test and artifact logs available.
- [ ] Production/Preview origins, service bindings, D1/R2 resources and feature-worker origin drift reconciled.
- [ ] CORS allowlist minimal, active, exact HTTPS origins; stale Preview origins removed via approved change.
- [ ] Production deployment remains disabled until explicit release approval; rollback and deployment provenance tested.

### Database / backup / restore / R2
- [ ] Migration ledger/schema comparison on exact bound DB; do not rely on metadata table counts alone.
- [ ] R2 bucket name, account, jurisdiction, endpoint and access policy independently verified.
- [ ] EU backup encrypted; key custody/rotation/access reviewed; manifest/signature/hash validated.
- [ ] Isolated restore drill: integrity_check, foreign_key_check, schema/migration diff, tenant/payment invariants; restore proof retained.
- [ ] Retention/deletion/legal-hold policy and cleanup of temporary plaintext artifacts tested.
- [ ] Failure drills: interrupted export/download, corruption, wrong key/bucket/region, timeout, cleanup failure, access denied.

### API, security and data integrity
- [ ] Auth/RBAC/ownership checks cover every route and method; deny-by-default tests.
- [ ] Request limits enforced on declared and streamed bodies; invalid UTF-8, media type, schema, chunk, stream-error and cancellation paths tested.
- [ ] Uniform response headers, CSP/CORS, cache/no-store and error/early-return coverage reviewed.
- [ ] Rate limits/abuse protection validated under concurrency; trusted-proxy/IP assumptions reviewed.
- [ ] Webhook remains inert until provider signature, timestamp/freshness, merchant/account binding, atomic event claim, replay, idempotency and reconciliation are proven.
- [ ] Logs avoid request URLs/query/body/secrets/PII; retention, redaction, access and alerting documented.
- [ ] Dependency/action versions pinned, supply-chain and secret scans, CI runner reliability and artifact retention reviewed.

### Nexus Supra / automation
- [ ] Tenant- and permission-scoped jobs; input/output schema validation and prompt-injection boundary tests.
- [ ] Durable queue state, lease/heartbeat, fencing token and conditional finalization implemented/tested.
- [ ] Bounded retry/backoff/jitter, max attempts, terminal DLQ and operator alert.
- [ ] Reconcile uncertain external side effects before replay; financial/provider jobs never auto-replayed without idempotency proof.
- [ ] Human approval binds actor, tenant, resource, payload hash, amount/currency, expiry and one-time atomic consumption.
- [ ] Model/tool permissions, privacy, fairness, explanations and emergency stop verified; legal/financial decisions remain human-governed.

### Business journeys and finance
- [ ] Client/provider/admin onboarding, profile, verification, availability, matching, assignment, mission transitions, cancellations, claims and dispute journey tested end-to-end on Preview.
- [ ] Quote snapshot immutable: currency, fees, taxes, commission, provider amount, expiry and version.
- [ ] Financial ledger double-entry/reversal/idempotency, tenant scope, reconciliation and currency handling tested.
- [ ] Dashboard distinguishes reconciled actuals, unreconciled actuals and forecast; never labels ledger balance as available cash.
- [ ] PSP adapter and Stripe Sandbox full E2E: onboarding, intent/checkout, webhook, replay, partial/full refund, disputes, payout and reconciliation.
- [ ] Real payment capability remains disabled until approvals, operational and legal checks.

### Legal / privacy / territories
- [ ] Model-of-activity qualification (marketplace/intermediary/direct provider/mandate/employer/regulated services/payment facilitation) reviewed per territory.
- [ ] France/EU consumer disclosures, contracting professional identity, pricing/fees, withdrawal/exceptions, cancellation/refund, mediation, reviews, promotions and DGCCRF requirements checked against current official sources.
- [ ] DSA classification, obligations/exemptions, trader traceability and reporting assessed; applicability recorded rather than assumed.
- [ ] DAC7 applicability, diligence, registration and reporting reviewed.
- [ ] GDPR/CNIL: purpose/minimization, rights, retention, processors/Art.28, transfers, AIPD screening, breach process and security evidence.
- [ ] Algeria: current official texts, local consumer/e-commerce/data/payment rules, currency/PSP, qualifications/insurance and implementation instructions independently revalidated.
- [ ] Each future country has its own launch gate; official sources/date and legal counsel approval attached.
- [ ] No claim of legal compliance/certification before qualified human review.

### UX, accessibility, reliability
- [ ] Responsive mobile/desktop, keyboard/screen-reader, contrast, loading/empty/error/offline/retry states.
- [ ] No mock/prototype/local-storage business state in production-facing flows; all actions API-backed and authorized.
- [ ] Privacy-safe complaint/document uploads: malware scanning, access controls, retention, safe download and content type.
- [ ] Notifications consent-aware, deduplicated and contain no sensitive payload.
- [ ] Resilience: timeout, partial dependency failure, degraded mode, backup/restore, rollback and incident response exercises.

## Current known evidence / blockers (verify freshness before relying)
- Preview D1 UUID e3cf167c-37e1-4d72-9ac6-b3e27c14b97f: registry through 0022_supra_persisted_approvals.sql; tenant foundation tables were absent in latest read-only check. No migration executed.
- Frontend PR #114 Preview build failure: MODULE_NOT_FOUND scripts/build-pages.mjs on stacked branch; CI run failure has missing job steps/logs, cause UNKNOWN.
- Cloudflare account 2FA enforcement was observed false; admin action required.
- Preview CORS contained many historical Pages Preview origins; cleanup/revalidation required.
- API PR #496 body guard/webhook: exact-head security/build workflows passed; webhook remains inert (503); no PSP E2E.
- API PR #478 tenant bootstrap: exact-head build, V7 and migration SQL workflows passed; draft and not deployed; D1 migration not applied.
- API PR #486 R2 jurisdiction/cleanup: configuration/security/migration tests passed at last check; draft; no backup/restore executed.
- API PR #491/#492 headers and body guard: tests/build reported PASS at reviewed heads; draft and undeployed; route-wide schemas/limits remain open.
- Compliance matrix PR #498/#501 documentation only and draft; legal validation pending.
- Production, live payments and remote Production migrations remain NO-GO.

## Evidence record template
For each checkbox, record:
- Gate ID / scope:
- Owner:
- Source commit / PR / workflow / deployment / resource:
- Test or operational evidence:
- Result: PASS / FAIL / UNKNOWN / NOT APPLICABLE (with rationale):
- Date verified / expiry or recheck:
- Reviewer / approval:
- Residual risk and follow-up:

**Unknown is not PASS. CI green is not deployment/runtime acceptance. Documentation is not implementation. Preview is not Production.**


## Current evidence snapshot — 29 Nov 2026 (read-only; recheck before release)

### Cloudflare / R2 / D1
- Pages production deployments are disabled. Latest canonical Pages deployment observed: 12 Nov 2026, commit `d31e12a29e50e737736d5fa5847d9f6a712721f5`; production build command is syntax-only and `uses_functions=false`.
- Pages Preview exact commit `73dac7e3009dc3d4d1ef3969b34a950ca4dff29e` succeeded with 103 tests, 0 failures, and `SAFE_PREVIEW_SHELL`; `uses_functions=false`. This is not app/API E2E.
- API Worker production latest deployment observed 12 Nov; API Preview latest deployment observed 18 Nov. No current API Preview deployment/E2E evidence.
- Preview D1 has 94 tables and 23 migration records (latest `0022_supra_persisted_approvals.sql`); backup run/object/verification tables have 0 records.
- Production D1 has 37 tables, no `d1_migrations` or backup tables; its schema differs from Preview. Restore-validation D1 has only `_cf_KV`, no migrations or backup tables. Metadata table counts were not used as proof; read-only `sqlite_master` and SELECT checks were used.
- Preview Worker `BACKUP_BUCKET` binding references missing `prochelia-preview-backups-eu-v2` (404). Existing R2 buckets have location `WEUR`, jurisdiction `default`; no `eu` jurisdiction proof. Backup workflow is manual (`workflow_dispatch`) and no backup/restore run evidence exists. Do not export or restore until bucket/jurisdiction, key custody and authorization are closed.

### Exact-head CI — draft candidates
- PR #504 previous head `ee63ab0a527cfa558a7aae6b9078a2139d1d7b0f` (superseded): compliance metadata 30/30 PASS; V7 72/72 PASS; Worker build PASS, no deploy. Current result is recorded in the 29 Nov compliance refresh below.
- PR #514 `44192c2ee68c1fac978ebb7c10d29d73ccfb1763`: public-catalogue regression 2/2 PASS; V7 72/72 PASS; Worker build PASS. Actions pinned to immutable checkout/setup-node v5 SHAs.
- PR #508 previous head `3be305df5f895f5953cbec4bfc1b0715aa77303c` (superseded): migration SQL, migration validation, Worker build and V7 PASS. Current exact-head result is recorded below.
- PR #507 `724b895748b9226cd4021d8b614f109f703dfae3`: migration SQL and V7 PASS.
- PR #118 in `-prochelia` `73dac7e3009dc3d4d1ef3969b34a950ca4dff29e`: Origin-gate syntax corrected at all 3 wrappers; Pages Preview 103/103 PASS. Draft only; API Worker not deployed.

**Still NO-GO:** no PR merge, production deploy, migration, payment activation, Stripe Sandbox E2E, R2 backup/restore, tenant-isolation/API E2E, or human legal/operational approval. This snapshot is evidence of checks only, not release approval.

- Production Pages environment contains `SUPRA_API_ORIGIN=https://feat-supra-intelligence-governance-v1-prochelia-api.rzem92.workers.dev/`; Cloudflare GET confirms that Worker script is **404/not present**. The current static `index.html` source does not reference that variable and Pages `uses_functions=false`, so its runtime use is unproven; treat as stale configuration drift requiring review, not as a confirmed active dependency.
- Current health of the hardcoded API endpoint `https://prochelia-api.rzem92.workers.dev` could not be verified from this environment (web fetch/DNS unavailable); do not rely on historical health results.

- Current main `index.html` blob is identical to the 12 Nov production Pages deployment. Source audit: **163 localStorage references**, including seeded client/intervenant records and a demo mission, plus local business-state persistence. The current main page is static (`uses_functions=false`), so this is not server-backed proof and is a launch blocker. No data was modified. PR #118 Preview output is the safe shell, not a replacement production application; it remains draft and must not be merged/deployed without a human decision.


## Compliance evidence refresh — 29 Nov 2026
- PR #504 exact head `bb2ee0e50d4400b23d23fa0b3e606e8cbde3c556`: 46 sources / 16 territories / 20 categories / 5 activity models; metadata tests **31/31 PASS**, V7 **72/72 PASS**, Worker build validation **PASS** (no deploy).
- Official Assembly resolution proposal 3187 (22 Sep 2026) opened; it is non-binding, and its authors' assertion of no transposition is not proof of Government status or enacted law. France's Platform Work Directive transposition deadline is 2 Dec 2026; status/qualification remain pending official docket and counsel review.
- EU AI Act Article 50 FAQ and Algeria Law 25-11 JORADP source opened and registered; controls remain UNVERIFIED and market activation stays false.

- Table-presence recheck: Preview D1 has `d1_migrations` and backup tables, but **no** `tenants`, `tenant_memberships`, `tenant_invitations`, `tenant_session_context`, `payment_accounts`, `payment_transactions`, `payment_webhook_claims` or `payment_webhook_settlements`. Production and restore-validation D1 lack all of those plus migration/backup ledgers. Tenant and PSP schemas remain candidate migrations only.

- D1 jurisdiction recheck: `prochelia-db` (the production Worker `DB` binding) reports `jurisdiction=null/default`; current GET does not return a verified region. It is **not proven EU-jurisdictional**. Preview and restore-validation D1 explicitly report `jurisdiction=eu`. Treat production data residency and any transfer assessment as P0; no database move or migration attempted.

- PR #508 current head `4e8fcbf1cb5e79540b584371029c88692aec03c8`: V7 **138/138 PASS**, legacy/canonical migration SQL **PASS**, migration validation **PASS**, Worker build **PASS** (no deploy). The duplicate claim-token column introduced in an intermediate candidate was removed; legacy `0007` and canonical `0025` remain the claim-token additions. No remote migration.

- Tenant schema candidate PR #462 head `fb7207b729c019a1a51448fbceb54841e8b25a68`: canonical migration SQL and V7 pass, but PR explicitly remains **schema-only**—no tenant resolver, no business-table ownership/backfill, no API enforcement or cross-tenant E2E. The Preview/Production D1 table checks confirm tenant tables are not currently installed.

- PR #117 `97825640b1879cbf606f63439f0ec4b5b6d1cc82`: GitHub Actions run `46235832002` failed to start (runner identifier `0`); Pages Preview smoke build reports **105/105 PASS**. No Worker/API deployment or E2E.

- Main API audit confirms public `GET /api/prestations` currently calls `SELECT * FROM prestations ORDER BY id` and returns every row without an active filter or field projection. Draft PR #514 proposes an active-only allowlisted projection and has exact-head CI PASS, but it is **not merged/deployed**. Treat public catalogue disclosure/eligibility as P0; do not merge without human review and Preview runtime test.


## 29 Nov 2026 refresh — exact-head evidence and blockers

### Candidate CI evidence (draft / not deployed)
- **Rate limiter PR #524**, exact head e4dc60812d44c8d3b59c3e28d2a997d189054533: production rate-limit regression **PASS**, V7 **PASS**, Worker build **PASS**. Runs: https://github.com/rzem92-png/prochelia-api/actions/runs/46298763723, https://github.com/rzem92-png/prochelia-api/actions/runs/46298763664, https://github.com/rzem92-png/prochelia-api/actions/runs/46298763708. No D1 write/migration, deployment, secret, payment or Production action. Trusted CF-Connecting-IP ingress/service-binding provenance, D1 Preview RETURNING semantics, schema drift and event-traceability design remain OPEN.
- **Complaint intake PR #451**, exact head add6e05cb42d910e83943e34129802c5e29df4d3: complaint scope/idempotency regression **29/29 PASS** (run https://github.com/rzem92-png/prochelia-api/actions/runs/46096098074), V7 and Worker build validation PASS. Draft, unmerged.
- **Operational case issue #527 / stacked draft PR #530**, exact head f196413f45f21e393393ab27ee1b6bfee6ed88e6: complaint regression **29/29**, V7 **72/72**, case scope/wiring **16/16**, Worker syntax/guarded Preview/Wrangler bundle PASS. Runs: https://github.com/rzem92-png/prochelia-api/actions/runs/46300428298, https://github.com/rzem92-png/prochelia-api/actions/runs/46300428311, https://github.com/rzem92-png/prochelia-api/actions/runs/46300428292, https://github.com/rzem92-png/prochelia-api/actions/runs/46300428304. Draft stacked on #451; no authenticated D1 route E2E.
- **Compliance matrix PR #525** exact head a2060fb0cb9d586d885ea440dcfbe1696d7a28b3: documentation refresh adds L.616-1 mediation coordinates and verifies AI Act Regulation (EU) 2026/1744 dates/prohibitions. Documentation only; no counsel approval.
- **Founder economy/Nexus Supra requirements** issue #528, draft PR #529 exact head 058b81a49306bd0ad270028e394455d009558c25: requirements baseline only; finance model, product, ledger/PSP, Supra permissions/connectors, legal and runtime implementation remain OPEN.
- **Branding PR #526** exact head 953e1171317902e4b1789ef8f35ae0a96c575280: draft API branding change; no merge/deploy.

### Superseded / duplicate-track disposition
- PR #521 complaint fail-closed candidate is marked **superseded** by #451 + stacked #530; retained open/draft for human close/archive decision, not to merge.
- Pages safe build PR #122 remains draft; added focused no-deploy workflow on head ea676d5be1269600663a20be0d6d1c3dfd56545b. Two attempts failed before runner startup (job steps=null); no test result.
- Pages target resolver PR #123 is now stacked on #122 to avoid duplicate build-script changes. Its latest run failed before runner steps (runner ID 0); no exact-head code test evidence. Both remain draft.

### Live/remote verification still unavailable or not executed
- Cloudflare account resource inventory (Workers, D1, R2, MFA enforcement, deployment settings) was not completed: connector search/execute failed with Unexpected token ); no resource changes occurred. Feedback submitted to Cloudflare: f5100f73-29c6-4a3d-90d9-12595edd2089.
- MFA enforcement/member 2FA remains a **human action**.
- D1 migrations/tenant foundation, Production-vs-Preview schema provenance, isolated migration/restore, R2 EU jurisdiction/key/permission/backup integrity and restore drill: **NOT EXECUTED / BLOCKED**.
- Stripe Sandbox full E2E, PSP adapter, refund/payout/reconciliation: **NOT EXECUTED**.
- Full frontend/API-backed client/provider/admin journeys, tenant adversarial tests, production deployment provenance and legal/counsel validation: **OPEN**.
- No PR merge, Production deployment, remote migration, R2 write/delete, real payment, secret/permission change or irreversible action.

**Decision:** production and commercial activation remain **NO-GO**. CI green proves only the reviewed code/tests at those exact heads; it does not close runtime, data, jurisdiction, PSP, MFA or human approval gates.


## Fresh evidence update — 29 Nov 2026 (Cloudflare API read-only; 20:04 UTC)

**Scope:** direct Cloudflare API GETs only. No account, Worker, Pages, D1, R2, permission, secret or deployment settings changed. Historical resource/repository names below are identifiers, not the BELYBUZ brand.

### Cloudflare identity / MFA / privilege
- Cloudflare API access is authenticated to one account; account-member inventory returns one accepted member with **Super Administrator — All Privileges**.
- The member detail confirms `two_factor_authentication_enabled=false`. Account-level `enforce_twofactor` was previously observed false; it was not exposed by the read endpoints available in this run. **Human action: enable MFA and verify account enforcement in Dashboard; do not change access automatically.**
- Least privilege remains a release gate. Do not create or rotate credentials through this automation.

### Pages deployment / branch safety
- Pages project identifier remains `prochelia` (historical project name). Production branch is `main`; **production deployments disabled**, Preview deployments enabled.
- Latest Pages deployment observed is a **successful Preview** on branch `fix-pages-safe-build-main-20261129`, commit `ea676d5be1269600663a20be0d6d1c3dfd56545b`; deployment ID `d7e551aa-8a33-435f-9c12-9a0523d13084`. This verifies the safe-build Preview deployment only; it is not a production build or backend E2E.
- Preview configuration has an empty trusted API origin and empty Supra API origin, and references service `prochelia-api-preview`; the safe shell is intended not to use the application/backend.
- Production configuration currently contains service `prochelia-api` and `SUPRA_API_ORIGIN=https://feat-supra-intelligence-governance-v1-prochelia-api.rzem92.workers.dev/`. Read-only Worker inventory/settings confirms the corresponding script **does not exist** (Cloudflare 404 / code 10007). Treat this as a stale/invalid production config reference and P0 configuration drift. Production deployment is disabled; no config edit was made. It must be corrected/revalidated in a reviewed staged change before any production activation.

### Workers / Nexus Supra / observability
- `prochelia-api` exists; latest deployment record observed 12 Nov 2026 20:50 UTC. Its binding inventory is D1 `DB` only. Observability is **disabled**; logs are enabled/persisted with invocation logs, traces disabled. Cron schedules: none.
- `prochelia-api-preview` exists; latest deployment record observed 18 Nov 2026. It has D1 `DB` plus non-secret configuration bindings; observability enabled, query redaction enabled, invocation logs disabled, traces disabled, issues enabled. Cron schedules: none.
- `prochelia-api-r2-preprod` exists with R2 binding `R2_STAGING` and secret binding `R2_TEST_TOKEN` (secret value not read). Its deployment history is dated 7 Nov 2026; no schedule observed.
- The Worker name referenced by Production Supra origin is not present in the account inventory. No Nexus Supra scheduler/Worker was verified deployed; H24/7 remains a target, not an operating capability.

### D1 / R2 inventory
- Read-only D1 inventory returns 10 databases, including `prochelia-db`, `prochelia-preview-db`, `busy-n-staging`, and several restore-validation/test DBs. API `version=production` labels are not evidence of app-environment identity. No D1 contents, migration, schema or restore test was run in this cycle.
- R2 inventory returns four bucket names: `prochelia-preview-backups`, `prochelia-preview-backups-eu`, `prochelia-preview-backups-eu-locked`, `prochelia-production-backups-eu`. The API inventory did not establish object integrity, encryption/key custody, jurisdiction or restore success. **EU jurisdiction is not proven by bucket naming.**
- No backup, export, object write, deletion, lock change or restore was attempted.

### GitHub / CI freshness
- PR #530 exact head `f196413f45f21e393393ab27ee1b6bfee6ed88e6`: complaint 29/29, V7 security 72/72, operational-case 16/16, Worker build PASS (4/4 workflows success).
- PR #524 exact head `e4dc60812d44c8d3b59c3e28d2a997d189054533`: rate-limit regression, V7 and Worker build PASS (3/3).
- PR #526 brand exact head `953e1171317902e4b1789ef8f35ae0a96c575280`: brand regression, V7 and Worker build PASS (3/3).
- PRs #525 (territorial compliance) and #529 (user economy/Nexus Supra vision) are documentation-only drafts; their content is not implementation or legal validation.
- `-prochelia` PR #122/#123 remain draft and stacked. Cloudflare Pages deployment of the safe-build branch above succeeded; the GitHub Actions runner failures previously reported for PR #123 had no executed test steps, so do not infer code-test results from those failures.

**New release blockers from this read-only audit:** (1) account member 2FA disabled; (2) broad Super Administrator privilege; (3) Production Pages config points to nonexistent Supra Worker; (4) production API observability disabled and no schedules verified; (5) backup bucket jurisdiction/integrity/restore still unknown. Keep NO-GO and require human review for all changes.


## Verification follow-up — Pages safe-build logs / Actions retry (29 Nov 2026)

- Cloudflare Pages deployment `d7e551aa-8a33-435f-9c12-9a0523d13084` logs were read. The exact commit `ea676d5be1269600663a20be0d6d1c3dfd56545b` ran the configured Node test/build command; **14 tests passed, 0 failed**, output mode `SAFE_PREVIEW_SHELL`, no Functions directory, and asset deployment succeeded. This is Preview-only and proves the safe shell, not application/backend journeys.
- Cloudflare's build log emits a non-fatal warning: `wrangler.json` was not recognized as a valid Pages configuration because it lacks `pages_build_output_dir`; Cloudflare skipped that configuration and continued. This should be reconciled in a separate reviewed change, not treated as a deployment failure or silently ignored.
- GitHub Actions failed job on PR #122 was re-run. Latest attempt still fails with **zero job steps**; job logs returned BlobNotFound. This is consistent with runner/workflow infrastructure failure and is not a code-test failure. PR #123 and #120 re-runs were accepted and are queued at this snapshot; results not yet available.
- Cross-source conclusion: the Cloudflare Pages Preview build is successful and has concrete 14/14 test evidence; GitHub Actions runner results remain infrastructure-limited. Production stays disabled and NO-GO.

- Follow-up polling completed: PR #122/#123/#120 latest GitHub Actions attempts all ended `failure` with empty `steps=[]` (no job execution); PR #122 job-log retrieval also returned `BlobNotFound`. These remain infrastructure-unverified. Cloudflare Pages deployment logs for #122's exact commit independently show 14/14 tests and successful safe-shell publish.


## Revalidation snapshot — 30 Nov 2026 (read-only; NO-GO)

### Bound D1 schema evidence
- Main `wrangler.jsonc` binds Production `DB` to `prochelia-db` (UUID `04f52830-ef5a-4f17-a640-42bbc2381bba`) and Preview to `prochelia-preview-eu-2026-11-17` (UUID `e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`).
- Preview EU: 95 total tables (93 application, 1 `_cf_KV`, 1 SQLite internal `sqlite_sequence`); migration registry has 23 entries, latest `0022_supra_persisted_approvals.sql`. No `tenants`, `tenant_memberships`, `tenant_audit_events`; `operational_cases` has no `tenant_id`.
- Production-bound D1: 37 total tables (36 application, 1 `_cf_KV`; no `sqlite_sequence`); no `d1_migrations`; no tenant/membership/audit tables; `operational_cases` has no `tenant_id`; database metadata jurisdiction is null and the read query served from WEUR.
- All SELECT/PRAGMA queries returned `changed_db=false`, `rows_written=0`; no business row data was read. Direct metadata + SQL inventory supersedes the D1 collection endpoint's unreliable `num_tables=0` fields.

### Operational-case candidate lineage (all drafts/unmerged)
- #532 direct-case creation containment, head `e5b2f6ae410642388a4c7da78aca03887cc1b98e`, base current main: 2/2 CI PASS. Public `POST /api/cases` returns 503 before D1; disables creation for all callers.
- #530 scope/intake candidate, head `02eadb1b8e2bedb00a38c45f16fccab684c1afcb`, base #451: 4/4 CI PASS (21/21 operational-case tests, 29/29 complaint tests, V7, Worker build).
- #535 snapshot approval/claim candidate, head `da9eae1e0d17bc08bef37fe8f6818eb59e8211dd`, stacked on #530: 4/4 CI PASS; focused 30/30 tests recorded. D1 SQL compatibility was EXPLAIN-only; no live race/transaction test.
- Recovery blocker remains: crashes/finalization failures can leave approval/case `EXECUTING`; no lease/reconciliation path proved. Tenant/ownership E2E and independent review remain open.
- #451 and #521 are older/containment alternatives. Do not merge stacked or competing candidates independently; select one reviewed lineage.

### Rate limit, payment, tenant and finance candidates
- #524 rate-limit candidate: 3/3 CI PASS; #537 HMAC privacy follow-up, head `8664f9c9731cc51e643b485e1a4cf658f919cb2f`, stacked on #524: 3/3 CI PASS. Secret `RATE_LIMIT_HASH_KEY` is not configured/verified; ingress provenance, actual D1 concurrency and retention remain open.
- #533 blocks mission-payment creation with 503 before D1: 2/2 CI PASS. This is containment, not PSP integration.
- #531/#534 tenant-context validation line is stacked; #534 exact-head V7, migration SQL tests and Worker build PASS. It does not provision or integrate the tenant architecture.
- #536 ledger/PSP/settlement/payout architecture is documentation only; no adapter, schema, Sandbox E2E or live money.

### Infrastructure and legal
- R2 default/WEUR namespace read-only inventory: 4 buckets, all `jurisdiction=default`; Preview default `prochelia-preview-backups-eu` has 10 objects (5 encrypted `.gpg` + 5 `.sha256`), Production default bucket has 4 (2 + 2), and default `-locked` bucket is empty/no lock rules. Latest listed artifacts are 16 Nov Preview and 15 Nov Production. Earlier header-based evidence #7265842566 reports the EU namespace `prochelia-preview-backups-eu-v2` (jurisdiction `eu`, EEUR) with 6 objects dated 17 Nov, but this connector cannot repeat that header query. #516 target `belybuz-preview-backups-eu-v2`, #517 target `prochelia-preview-backups-eu-v2`, and #483 locked-bucket target diverge. Sidecars hash plaintext SQL, not ciphertext; no independent decrypt/checksum/restore was performed.
- #502, #518, #525, #529 remain documentation drafts; no legal/territorial qualification, financial forecast, founder GO or compliance certification.
- Production deployment, real payments, payouts, refunds, remote migrations, secret changes, destructive actions and merge remain unauthorized.

**Decision: NO-GO.** CI green on isolated candidates is not Production certification. Release gates require exact integrated lineage, authenticated Preview E2E, tenant adversarial tests, live D1 transaction/race evidence, verified EU backup/restore, PSP Sandbox/reconciliation, legal/security/privacy/finance review, 2FA/least-privilege remediation, and explicit human/founder authorization.


### New containment integration — 30 Nov 2026 07:27 UTC
- #539 combined containment candidate is stacked on #532 (rather than the competing #533 branch): direct `POST /api/cases` and `POST /api/payments/mission/create` both fail closed with 503 before D1 access. The added payment regression supplies forged mission/client/provider IDs, amount/commission and an idempotency key; it asserts zero D1 statements.
- Exact HEAD `be2a396225f0493cc4a95df433be7247379e943f`: V7 security SUCCESS (run 46373713287) and Worker build SUCCESS (run 46373713244; syntax, workflow lint, isolated Preview config, Wrangler bundle validation only). Draft, unmerged, not deployed; no live route validation or tenant authorization is implied.
- #533 closed as superseded by #539 only; not merged. #532 remains the base containment. #530/#535/#538 remain a separate stacked feature lineage; do not merge/re-enable creation before ownership/tenant authorization proof. #539 is a candidate guard consolidation, not final remediation.
- Main-code read-only review at `src/index.js` SHA `d54e20f81407228e56b9580053f212905200089d` found no `resolveTenantContext` integration in the file and readiness explicitly reports `TENANT_ISOLATION: NOT_VERIFIED`. Main branch remains unsafe baseline; issue #297 P0.
- All actions in this checkpoint are draft-branch/doc/comment operations only. No main changes, remote D1 write/migration, deployment, secret, payment, merge or Production action.

**NO-GO remains unchanged.**


### Login throttling overlap audit — 30 Nov 2026
- #505 exact head `ac1e59b61c17ee242236a87c37cf23f0c1aba136`: Workers Builds, V7 security and Worker build all SUCCESS. Login-specific candidate includes 5/email + 20/IP fixed-window atomic reservation, bounded 8 KiB JSON, dummy PBKDF2, fail-closed auth limiter schema and SQLite concurrency tests.
- #505 also contains a generic production limiter overlapping #524/#537. Its reviewed candidate returns `ok:true` if trusted `CF-Connecting-IP` is missing (subject hash null), creating a fail-open path; its subject pseudonyms use unkeyed SHA-256 and route-only buckets. This overlap is recorded on #505.
- Integration decision: **do not merge #505 independently**. Preserve the login-specific controls but reconcile the generic limiter with #524 → #537 (trusted-IP fail-closed, family + route atomic counters, HMAC), and consider HMAC for email/IP login bucket subjects. Exact integrated tests must cover missing secret/schema, malformed IP, IPv4/IPv6, concurrency and request-body boundaries.
- No change to runtime/main; candidate remains Draft. Production NO-GO.


### Integrated login throttle privacy lineage — 30 Nov 2026 07:32 UTC
- Login-throttle #505 was reviewed for overlap with #524 → #537: it contained a generic limiter with a fail-open missing trusted-IP path and unkeyed subject hashing. #505 is now closed **superseded, unmerged**.
- Draft #540 carries login-specific controls into #537 HMAC branch: 5 attempts/email + 20/IP per 15 minutes, bounded 8 KiB login JSON, dummy PBKDF2 for unknown/inactive/corrupt-hash users, successful-login email bucket clear, HMAC pseudonyms using shared `RATE_LIMIT_HASH_KEY` (>=32 UTF-8 bytes), fail-closed behavior, and SQLite regressions. CI now runs the login tests.
- #540 exact head `836933bd111f907afcd07ba2760539b9394b9d39`: rate-limit, V7 security and Worker build are IN_PROGRESS at evidence snapshot. Await completion before any approval; review exact test output.
- No secret configured, no migration applied, no merge/deployment/runtime/Production action. Keep NO-GO.


### Route-scope matrix seed — 30 Nov 2026

This is a **seed inventory**, not an exhaustive route list or authorization acceptance matrix. Source baseline: `main` `src/index.js` SHA `d54e20f81407228e56b9580053f212905200089d`, `src/v7-routes.js` SHA `3cef3ab687951362058f6f9cf5f3884678c5cbf3`. All tenant/resource authorization is currently **NOT VERIFIED** on main.

| Route group / representative endpoints | Baseline role/auth | Tenant/resource scope evidence | Interim control / release condition |
|---|---|---|---|
| Tenant context: `/api/tenant/context`, `/api/tenant/context/select` | Session-auth candidate in #466 | Context selection only; no business-route middleware | #531/#534 candidate checks D1 result/row shape; does not prove isolation |
| Client/intervenant/mission reads+writes: `/api/clients`, `/api/intervenants`, `/api/missions` | Route-specific; inventory incomplete | Tenant ownership not demonstrated | Deny by default until route × role × ownership tests |
| Operational cases: `/api/cases`, `/api/cases/approve`, `/api/ops/case/execute` | Role check present in case-create baseline | Caller-supplied IDs; scope not verified | #532/#539 candidate blocks direct create before rate-limit/schema D1; approval/execution still require scope proof |
| Complaints: `/api/complaints` | Candidate ownership protections #451 lineage | Scope and tenant integration not fully proved | Test all ID-bearing reads/writes; do not merge stacked case features before tenant gate |
| Finance: `/api/finance/*`, `/api/journal`, `/api/ops/dashboard` | Role-specific/partial | Tenant-scoped query audit absent | Redact sensitive fields; tenant filtering and ownership matrix required |
| Payments: `/api/payments/mission/create`, payout, dispute, finalize, webhook | Manager role checks exist for some paths | Party/mission/tenant/quote binding incomplete | #539 blocks mission-create; webhook/payout/settlement require independent signature, idempotency, scope and reconciliation evidence |
| V7 finance/check routes: `/api/v7/finance/calculate`, `/api/v7/check/*` | Auth is passed into V7 handler; exact per-route policy varies | Tenant/resource scope not established | Route-specific authorization + adversarial tests before enabling any writes |
| Security/identity: `/api/security/*`, `/api/auth/*` | Authentication/verification controls exist | Account/session scope, sensitive event privacy and recovery require separate review | Exact route × role checks, secret/config evidence, no PII logs |
| Admin/ops: `/api/jobs/process`, `/api/ops/outbox/process`, `/api/system/*`, backup | Privileged/role-specific | Tenant boundary and operational separation must be verified | Allowlist, authorization, idempotency, audit chain, isolation, read-only diagnostic proof |
| Commercial/pricing: `/api/pricing/quote`, `/api/prestations`, `/api/metiers`, promotions | Varies | Tenant-specific catalog/quote integrity not verified | Server-derived catalog and immutable quote binding; no client-authoritative price |

**Acceptance evidence still required:** enumerate every route+method (including dynamic aliases), auth state, allowed role, selected tenant resolution, tenant status/membership freshness, resource owner predicate, body/query ID handling, D1 statements before authorization, side effects/outbox, negative cross-tenant tests, and positive same-tenant tests. Include no-tenant, revoked membership, suspended tenant, stale session, multi-tenant selection, pagination/filter, linked-object and concurrent mutation cases. This table must be expanded from code/tests; it is not a claim of completion.

**Release status:** P0 blocker #297. Do not merge or deploy tenant foundation as proof of route isolation. Production remains NO-GO.


### Login throttle integration checkpoint — 30 Nov 2026 07:36 UTC
- Standalone #505 is **closed unmerged as superseded** by integrated #540. #540 stacks login throttle controls onto #537 HMAC limiter; exact head was `076f2891e858d18a573616d481342eff69f25d05` and 12 tests initially had 11 PASS / 1 FAIL.
- Root cause of first failure: the test queried HMAC subject in base64url while generic limiter persists HMAC digest as hexadecimal. Corrected the assertion in commit `1857c9b1d5397a33ecf892d4ab57645d947edc7d`.
- Second run exposed counter assertion: generic limiter continued incrementing blocked requests beyond threshold+1. This was a real bounded-counter gap, not just a test mismatch. Candidate fix in commit `fa546cf7b5a2c43932fc6933e20b746dd574977a` saturates atomic UPSERT counter at `limit + 1` using SQL `MIN`; counters stay bounded while preserving blocked decision and atomic family/route writes. CI for this exact head has not yet reported results.
- #540 remains Draft / NO-GO until exact-head CI fully passes and external secret/schema/runtime validation. No production secret, migration or deploy. The standalone #505 is not to be revived; avoid duplicate integration branches.


### Login integration test correction checkpoint — 30 Nov 2026
- First integrated #540 run failed (worker-build job 141698818453): missing dummy-password helper/constant caused credential paths to return 500. This was corrected at commit `076f2891e858d18a573616d481342eff69f25d05`; subsequent run confirmed login/email/IP/success-clear/missing-schema tests PASS, but the family-counter assertion was incorrect.
- Assertion correction: test the aggregate `SENSITIVE:AUTH` counter and account for the two further blocked attempts that are intentionally recorded (23 total after 21 initial + 2 extra). Candidate current head `3ba2fea42c2eedf92ba76ce9a5a8fb829e6ae61e`; exact-head CI has not yet returned checks at this evidence snapshot. **No GO.**


### Login throttle exact-head PASS — 30 Nov 2026 07:36 UTC
- PR #540 exact head `fa546cf7b5a2c43932fc6933e20b746dd574977a`: Worker validation SUCCESS (login throttle tests 12/12, syntax, actionlint, isolated Preview config, Wrangler dry-run), Production rate-limit regression SUCCESS, V7 security SUCCESS.
- Integration #505 → #537 completed as candidate #540; standalone #505 closed unmerged. Initial test failures were resolved: test HMAC encoding now matches hex persistence; generic limiter counter now saturates at `limit+1` after the test exposed unbounded blocked-hit increments. Exact-head CI green.
- Release gates remain: configure secret separately (not done), apply/test canonical migration only after isolated backup/restore and human approval, validate real D1 atomic UPSERT/RETURNING/concurrency, verify trusted CF ingress and IPv6 normalization, privacy/retention/key-rotation review. No merge, migration, secret, deploy or production action.


### Login throttle final exact-head verification — 30 Nov 2026 07:37 UTC
- PR #540 current exact head `2dcd2f633f0a242b17f2f1ae59de9a4a810cee03`: **Worker build SUCCESS** (12/12 login tests, syntax, actionlint, isolated Preview config, Wrangler dry-run); **rate-limit SUCCESS**; **V7 security SUCCESS**.
- Evidence run IDs: Worker `46375078913` / job `141700588952`; rate-limit `46375078983`; V7 `46375078893`. Login tests cover fail-closed missing auth schema/key, bounded body, 5/email and 20/IP windows, successful email bucket clearing, concurrent limits, global route family, malformed email, dummy PBKDF2.
- Earlier failing exact-head runs remain recorded; the latest head is green. Candidate remains Draft and stacked on #537. Shared secret remains unset; migration 0020 is not applied; no deploy, merge, remote write or Production authorization.


### Rate-limit retention gap — 30 Nov 2026
- Exact-head #540 CI is green at `2dcd2f633f0a242b17f2f1ae59de9a4a810cee03`. Additional code review: login-specific `auth_login_rate_limits` records HMAC subject × window rows and only an index on `window_start`; no retention cleanup was found in candidate. Successful login deletes that email subject rows, but IP and failed/unknown email rows can accumulate. Global `security_rate_limits` requires its own retention owner.
- Acceptance: documented retention, bounded batch purge or maintenance mechanism, tests ensuring active-window counters aren't deleted, storage-growth assessment. Do not use request-path DDL or per-request unbounded cleanup. No code/runtime mutation made.


### Migration-lineage exact-head reconciliation — 30 Nov 2026
- #342 exact head `da59a779dc8013e912fda781989c402d72c7b520`: migration SQL, Nexus policy safety, V7 and Worker validation SUCCESS; canonical chain extends to 0044 tenant security records scope.
- #351 exact head `dbc0fdb7830c122b1433814e37239530cd4003cd` stacks on #342; Nexus policy, V7 and Worker validation SUCCESS; candidate removes runtime DDL from tenant-aware/payment routes.
- #462 exact head `fb7207b729c019a1a51448fbceb54841e8b25a68` is independent and introduces a conflicting new `0023_tenant_workspace_foundation.sql`; migration SQL and V7 checks SUCCESS. Do not merge/apply independently.
- Reconciliation recommendation: canonicalize the #342→#351 lineage; map the required workspace foundation semantics into it through issue #499, then validate the complete chain. No renumbering/cherry-pick/remote migration. Draft only; Preview/Production untouched.


### Migration 0044 legacy-attribution blocker — 30 Nov 2026
- Read-only review of #342 `0044_security_records_tenant_scope.sql`: legacy `mission_security` rows retain `tenant_id=NULL`, but `trg_mission_security_unscoped_no_update` blocks any update when old or new tenant is NULL. The stated controlled attribution process has no schema exception/procedure in this patch, so attribution is currently blocked by design.
- Acceptance: separately reviewed one-time attribution path with source evidence, deterministic ownership proof, ambiguous-row quarantine, maker-checker approval, dry-run counts, rollback, and negative tests. Do not relax ordinary guard or guess/backfill tenant IDs. No D1 change.


### Tenant branch rate-limiter merge dependency — 30 Nov 2026
- #351 tenant/no-runtime-DDL branch's `productionRateLimit` still uses read-then-write counter logic and separate audit insert. #537/#540 lineage has the newer atomic family+route UPSERT/RETURNING, normalized CF IP, HMAC privacy, and fail-closed schema/key checks.
- Integration rule: do not merge #351 limiter over #537/#540. Reconcile route gating with the modern limiter and retain/adapt regression tests. No code change/merge.
