# BELYBUZ Preview readiness and integration gate

**Review date:** 2026-12-30  
**Candidate:** PR #1239  
**Reviewed head:** `5f0cf7dbce43c40fea4c658247398a7023f90c41`  
**Scope:** Preview-only evidence. This document is not a production approval.

## Executive decision

Keep the invitation/onboarding feature disabled and keep PR #1239 in draft until the positive Preview acceptance path, isolated remote restore, payment Sandbox adapter, and independent security/privacy review have evidence. Do not merge or deploy this candidate to production on the basis of the checks listed here.

## 1. Invitation onboarding

Evidence:
- The candidate includes invitation-only organization onboarding and SQL guards for active tenant membership, inviter authorization, role/profile linkage, confirmed adulthood, token digest storage, expiry, and append-only invitation audit events.
- The latest recorded CI for the reviewed head passed migration SQL tests, V7 security regression tests, and Worker build validation.
- Synthetic SQL tests cover expired invitations and invitations whose inviter loses active membership.

Remaining gate:
- The current Preview E2E workflow asserts onboarding is disabled and expects HTTP 503 for invitation creation and acceptance. It is a fail-closed regression check, not proof of successful CLIENT and PROVIDER invitation acceptance.
- Add a separate, manually approved, Preview-only positive E2E run with synthetic fixtures, exact Worker/Pages/D1 identity checks, CLIENT and PROVIDER scenarios, existing-account acceptance, expiry/revocation/replay/authorization/cross-tenant cases, secret redaction, and unconditional cleanup verification.
- Obtain review from a maintainer who is not the PR author.

## 2. D1 migrations 0034 and 0035

Observed Preview database:
- Name: `prochelia-preview-eu-2026-11-17`
- UUID: `e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`
- Both `0034_organization_invitation_onboarding.sql` and `0035_invitation_acceptance_guard_hardening.sql` are recorded in `d1_migrations`.
- The invitation trigger inventory was observed on the Preview schema.

Important migration review finding:
- Migration 0034 already creates `trg_org_invitation_accept_requires_membership` with checks for active intended-role membership, active organization, still-authorized OWNER/MANAGER inviter, and non-expired invitation.
- Migration 0035 drops and recreates that trigger with the same predicate and body. On the reviewed source, 0035 therefore re-installs the guard but does not add a distinct business invariant.
- The synthetic migration test verifies safe re-application and preservation of both acceptance guards. This is useful idempotence evidence, not proof that 0035 adds a new security condition.

Do not rewrite migration history or apply another remote migration to conceal this discrepancy. Preserve the already-applied history; document 0035 as a reinstall/normalization migration unless a genuinely new invariant is designed, reviewed, and introduced through a new forward-only migration.

## 3. Pages → BFF → Worker → D1

Observed Preview configuration:
- Pages project: `prochelia`.
- Pages service binding `PROCHELIA_API` targets `prochelia-api-preview`.
- Pages service binding `NEXUS_SUPRA` targets `belybuz-nexus-supra-preview`.
- The Preview Worker has a D1 binding to the pinned Preview database and R2 bindings for evidence and backup buckets.
- The latest observed Pages Preview deployment used branch `fix/home-services-workbench-pagination-20261225`, commit `0294930b644cf403e3633aed5bd0d378a030a1f6`. The candidate PR head is a different commit and branch.

Remaining gate:
- Existing E2E checks the Pages BFF and Worker for directory access, tenant isolation, and disabled onboarding. It does not execute the invitation acceptance success path.
- Before a positive run, establish a reproducible release manifest tying the exact Pages artifact, BFF, Worker version, and D1 migration state together. Do not infer that a service binding alone proves version alignment.

## 4. Backups and restoration

Observed:
- R2 bucket: `prochelia-preview-backups-eu-locked`.
- 15 encrypted SQL backup objects and 15 checksum companions were listed under the Preview D1 prefix.
- Latest observed encrypted object: `preview-d1/prochelia-preview-eu-2026-11-17/2026/12/29/52462872976-7886eae8f4b8.sql.gpg`.
- D1 backup tracking tables `backup_runs`, `backup_verifications`, and `backup_objects` each had zero rows at the time checked.

Remaining gate:
- The existing scheduled backup workflow was observed to export, encrypt, checksum, and upload a GitHub Actions artifact; it does not by itself establish the provenance of the listed R2 objects.
- Run the dedicated manual R2 restore workflow against its isolated test D1 only. Verify object checksum, decryption, SQL import, migration registry, schema inventory, foreign-key check, and SQLite integrity. Preserve logs/manifest without secrets.
- Do not restore into the active Preview database or Production.

## 5. Payment Sandbox

Observed code behavior:
- `paymentsConfigured` remains false.
- Mission payment creation records a pending transaction but reports `PAYMENT_PROVIDER_NOT_CONFIGURED`.
- Finalization requires verified PSP settlement and remains fail-closed.
- Settlement webhook events are rejected until the atomic settlement ledger is implemented.

Remaining gate:
- Implement a real PSP Sandbox adapter behind a separate non-production configuration.
- Add automated tests for signed and invalid webhooks, idempotency, duplicate/out-of-order events, charge/settlement, refund, payout, ledger reconciliation, and failure recovery.
- No live payment or production PSP credentials are part of this gate.

## 6. Security and privacy

Evidence:
- V7 security regression CI passed on the reviewed candidate head.
- Invitation and tenant-isolation guards are covered by source-level and synthetic tests.

Remaining gate:
- Conduct a separate threat-model and privacy review covering token leakage, session handling, least privilege, tenant isolation, audit-log redaction, data minimization, retention/deletion, access/export rights, processor/subprocessor handling, and incident response.
- Record evidence and owners for each control. Passing a regression suite is not a GDPR compliance certification.

## 7. Final integration sequence

1. Obtain independent maintainer review of PR #1239 and resolve review comments.
2. Keep migrations 0034/0035 immutable; record the 0035 semantic finding and preserve the re-application test.
3. Build and run the opt-in positive invitation E2E on isolated Preview fixtures with guaranteed cleanup.
4. Pin Pages, BFF, Worker, and D1 to a single auditable candidate manifest.
5. Execute and retain evidence from the isolated R2 restore test.
6. Implement and test PSP Sandbox and atomic ledger behavior.
7. Complete the security/privacy review and remediation.
8. Re-run all CI on the exact final commit; then obtain explicit release approval before any production change.

## Safety boundary

At the time of this review, onboarding remains disabled. No production deployment, merge, live payment, or production data operation is authorized by this document.


## Evidence refresh — 2026-12-30 05:54 UTC

The PR head advanced after the initial review above. The code head evaluated immediately before this evidence refresh was
`95e3b7681ee2549eeeb45bac4f0ccd02c4cdc445`. Exact-HEAD GitHub Actions
runs were fetched for that SHA and all three completed successfully:

- V7 security regression tests: run `52688074940`; job `v7-security`
  passed workflow lint and V7 authorization regression tests.
- PROCHÉLIA migration SQL tests: run `52688074983`; job `migration-sql`
  passed isolated SQL migration and payment-ledger invariant validation.
- PROCHÉLIA Worker build validation: run `52688074902`; job
  `worker-build` passed Worker syntax, language/Preview CORS/Pages-to-Worker
  E2E contracts, guarded workflow lint, isolated config generation, and
  Wrangler bundle validation (no deployment).

This supersedes the earlier statement that the docs-only commit had no CI:
the exact current PR head now has three successful runs. These are CI results,
not a positive invitation acceptance test, remote restore test, PSP Sandbox
transaction, independent review, or production approval.

A fresh read-only D1 query reconfirmed that migrations 0034 and 0035 are
recorded as applied and that 11 `trg_org_invitation_*` triggers exist.
The three backup tracking tables still report zero rows. The live Worker
architecture inspection confirms the Preview Worker is deployed at 100% on
version `8a15f00e-0cb5-4f8e-b490-d4cf68200d8f`, with the expected Preview D1
and R2 resource bindings. The Pages deployment previously observed still
points to a different branch/commit than this PR head; a pinned release
manifest and positive end-to-end acceptance run remain required.

The PR currently has no requested reviewers and the fetched review submissions
are comments authored by the PR owner, not an independent maintainer approval.

## Evidence refresh — exact PR head 2026-12-30 (heure de relevé non consignée)

The code commit evaluated in this evidence refresh was
`2156907a464e4f704569ba063b79d3e361d832a3`. GitHub Actions for that exact
code commit report all three required workflows completed successfully.
This documentation update is a subsequent docs-only commit and has no
workflow runs of its own at the time of this check:

- Worker build validation: run `52690706018` — success.
- Migration SQL tests: run `52690706027` — success.
- V7 security regression tests: run `52690706010` — success.

The Worker build job includes syntax validation, language/Preview CORS and
Pages-to-Worker contract tests, guarded Preview workflow lint, isolated
configuration generation, and Wrangler bundle validation. Bundle validation
is not a deployment.

The PR remains open, draft, and unmerged. The only submitted review records
currently visible are `COMMENTED` reviews authored by the PR owner; there is
no independent maintainer approval and no requested reviewer. The PR head
contains a concurrent invitation-acceptance regression test requiring exactly
one successful acceptance and exactly one account, active membership,
ACCEPTED event, and session.

This refresh does not change any of the outstanding gates above: no positive
remote invitation E2E, no Pages/BFF/Worker/D1 release manifest, no isolated
R2-to-D1 remote restore evidence, no complete PSP Sandbox/atomic settlement
implementation, and no independent security/privacy review. D1 migrations
0034/0035 remain applied; do not rewrite their history. Onboarding stays
disabled. No deployment, merge, live payment, or Production operation was
performed.

## Infrastructure re-check — 2026-12-30 06:03 UTC

A fresh read-only Cloudflare API inspection reconfirmed the deployed Preview
Worker architecture. Worker `prochelia-api-preview` is at 100% on version
`8a15f00e-0cb5-4f8e-b490-d4cf68200d8f` (deployment
`bc5e448f-1c68-460b-84ee-f9f03e769b45`). Its D1 binding points to
`prochelia-preview-eu-2026-11-17` (UUID
`e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`); the two R2 bindings are the
Preview evidence and locked backup buckets. This confirms deployed Worker
bindings, not successful end-to-end traffic through the Pages BFF.

The newest successful Pages Preview deployment returned by the project API
remains deployment `701aeebb-5cac-47c6-886c-dc7b6ac010fe`, URL
`https://701aeebb.prochelia.pages.dev`, branch
`fix/home-services-workbench-pagination-20261225`, commit
`0294930b644cf403e3633aed5bd0d378a030a1f6`. It has Functions enabled and
service bindings to `prochelia-api-preview` and
`belybuz-nexus-supra-preview`. This is not the PR #1239 candidate commit;
the version-alignment gap remains.

A read-only D1 query reconfirmed 0034 and 0035 in `d1_migrations`, with
their recorded application timestamps (0034: 2026-12-28 19:29:41; 0035:
2026-12-29 06:16:32). The three backup tracking tables
`backup_runs`, `backup_verifications`, and `backup_objects` each still
contain zero rows. The R2 listing returned 30 objects under the Preview
prefix: 15 encrypted SQL objects and 15 checksum companions. This verifies
object presence only; checksum validation, decryption, SQL import, and
isolated D1 restore were not performed by this read-only check.

The latest documentation-only commits on the PR branch do not yet have
associated GitHub Actions runs. The last three green workflows remain tied
to code commit `2156907a464e4f704569ba063b79d3e361d832a3`; do not attribute
those results to subsequent documentation commits.

## Invitation regression coverage extension — 2026-12-30

The runtime test suite now includes two additional negative acceptance cases:
- A revoked invitation token is rejected with HTTP 404 and must not create
  a user or active CLIENT membership.
- An expired invitation token is rejected with HTTP 404 and must not create
  a user or active CLIENT membership. Expiry is simulated only in the
  in-memory SQLite fixture by dropping the immutable-identity trigger in
  that isolated test database; no Preview or remote database is modified.

These tests were added in code commit
`1cc800f6fc3a576004251df6276fdc18d3bd9607`. Their presence in the GitHub
file was re-fetched and verified. At the time this note was written, no
GitHub Actions runs were returned for that commit, so the new tests are
coverage additions only and are not reported as passing. Remote positive
E2E and independent review remain release blockers.


## Exact-HEAD CI refresh — 2026-12-30 (latest check)

The current PR #1239 head was fetched as `87ac386cbaa8260a19a6dad333f1ddf7a62fe0f7`. GitHub Actions for this exact SHA have now completed with all three required workflows successful:

- PROCHÉLIA migration SQL tests: run `52692493113` — success.
- V7 security regression tests: run `52692493166` — success.
- PROCHÉLIA Worker build validation: run `52692493124` — success.

This exact-HEAD CI result includes the runtime regression coverage added for revoked and expired invitations. It validates the automated workflow suites only. It does not substitute for the manually approved positive Preview invitation E2E, the isolated R2 restore, a PSP Sandbox transaction/atomic ledger, Pages/BFF/Worker/D1 release-version alignment, or an independent security/privacy review.

PR #1239 remains open, draft, and unmerged. The review records fetched at this check contain no independent maintainer approval; the available submitted reviews are comments authored by the PR owner. The release gates and safety boundaries above remain unchanged: onboarding disabled, no production deployment, no merge, no live payment, and no Production data operation.


## Documentation-head CI refresh — 2026-12-30

The documentation commit `798d8f8c19515f2dff577d795d324354e6d280d3` has now also completed all three required GitHub Actions workflows successfully:

- Migration SQL tests: run `52692697829` — success.
- V7 security regression tests: run `52692697910` — success.
- Worker build validation: run `52692697846` — success. The Worker job completed syntax validation, language/Preview CORS/Pages-to-Worker E2E contract tests, guarded workflow lint, isolated Preview config generation, and Wrangler bundle validation only (no deployment).

This confirms the readiness-document update itself is covered by the same CI gates. It does not close the independent release blockers: positive Preview invitation E2E, exact Pages/BFF/Worker/D1 release manifest, isolated R2 restore, PSP Sandbox adapter and atomic ledger, and independent maintainer/security/privacy review. PR #1239 remains draft and unmerged; onboarding remains disabled and no Production operation was performed.


## Follow-up exact-HEAD CI — 2026-12-30

The documentation commit `fdb7a89ae461b8849af368a6ec2d8324ef6688af` has completed all three required GitHub Actions workflows successfully:

- Migration SQL tests: run `52692815294` — success.
- V7 security regression tests: run `52692815304` — success.
- Worker build validation: run `52692815290` — success.

A source re-check also confirms the scope limitation of the current Preview E2E: `.github/workflows/preview-directory-e2e-acceptance.yml` is reusable via `workflow_call`, not independently dispatchable, and its contract explicitly asserts that onboarding is disabled and invitation acceptance returns 503. It proves fail-closed directory/BFF/Worker tenant-isolation behavior, not a successful invitation acceptance. The invitation runtime suite separately covers positive and negative flows against in-memory SQLite, including CLIENT/PROVIDER, existing accounts, single-use/concurrent acceptance, expiry and revocation. No remote positive invitation run is evidenced.

The R2 restore workflow is manual and guarded to restore only into the separately pinned isolated D1 target; its presence is not evidence that it has run. The exact-HEAD CI success above does not close any manual Preview E2E, restore, PSP Sandbox, release-manifest, or independent review gate. PR #1239 remains draft and unmerged; onboarding remains disabled. No deployment, merge, live payment, or Production data operation was performed.


## Evidence refresh — PR head 469a38e23a08c3f7958dc1c30302fbbde8943aaa

The exact PR head `469a38e23a08c3f7958dc1c30302fbbde8943aaa` now has all three required GitHub Actions checks completed successfully:
- `worker-build`: success.
- `migration-sql`: success.
- `v7-security`: success.

The latest read of `.github/workflows/preview-directory-e2e-acceptance.yml` confirms its actual scope:
- It creates synthetic users, organizations, memberships, client/provider records, resource links and sessions in the pinned Preview D1.
- It exercises authenticated and unauthenticated directory requests against the Preview Worker and Pages BFF, including two-tenant isolation and pagination.
- It explicitly expects invitation creation and acceptance to return HTTP 503 `API_ROUTE_NOT_ENABLED`, because the Pages onboarding flag is false.
- It does **not** create an invitation, enable onboarding, or exercise successful invitation acceptance. It is not the positive invitation E2E required by this gate.
- Cleanup runs with `if: always()` and checks removal of the named synthetic fixture rows. This is useful cleanup evidence for this directory test, not a restore test.

PR #1239 remains draft/open with no requested reviewers. The only fetched review submissions remain owner-authored comments. No independent review is established.

No positive invitation E2E, Pages deployment of this PR head, isolated R2 restore, real Stripe Sandbox API call, or GDPR audit is evidenced by these checks. Do not mark the release gate complete based on CI alone.
