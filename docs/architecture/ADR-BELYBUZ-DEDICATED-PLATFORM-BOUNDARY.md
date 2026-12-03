# ADR — BELYBUZ integration boundary and controlled activation

- Status: proposed implementation guard; not an approval to deploy or merge
- Date: 2026-12-02
- Scope: the PROCHÉLIA product lineage, now identified as BELYBUZ
- Repository carrying the work: `rzem92-png/prochelia-api`

## Context

BELYBUZ is the new identity and continued evolution of PROCHÉLIA. It is one product lineage, not a second platform to build alongside the existing product. The repository name, Worker names and historical resource identifiers may remain PROCHÉLIA during a controlled transition; they do not override the product identity decision.

The implementation must preserve validated PROCHÉLIA code, data, infrastructure, audit history, customer identifiers, tenant boundaries, accounting invariants and operational knowledge. BELYBUZ capabilities are integrated incrementally into this existing product through explicit, reviewed interfaces.

## Decision

Adopt a **single-product, staged-integration boundary**:

- Do not create a parallel BELYBUZ production Worker, D1, R2 bucket, payment account, secret set or customer-data store merely to satisfy the new name.
- Retain the existing PROCHÉLIA runtime and resource bindings until inventory, compatibility, rollback and restore evidence support a deliberate cutover.
- Keep new BELYBUZ modules modular and unmounted until their route authorization, schema compatibility, persistence semantics and end-to-end behavior are proven.
- Use isolated preview and restore resources only as validation environments within the same product lineage, never as a duplicate production platform.
- Map each existing component as retain, refactor, replace or retire; every replacement must preserve required identifiers, tenant ownership, audit evidence and legal retention.
- Resource renaming, D1 migration, R2 movement, DNS changes, secret rotation and payment changes require a reviewed reversible plan and explicit human approval.

## Repository governance blocker — observed 2026-12-02

The GitHub API reported the repository's `main` branch as **not protected**. The connected GitHub integration cannot administer the required branch-protection endpoint. A live main-branch change/revert was also observed, so exact-head validation and review of base drift are mandatory.

Required administrative remediation, outside this Draft PR:
- Enable branch protection or an equivalent repository ruleset for `main`.
- Require pull requests, at least one independent approval, dismissal of stale approvals after new commits, and required status checks on the latest commit.
- Require conversation resolution and prevent force pushes and branch deletion.
- Restrict bypass permissions to a documented break-glass role; prohibit routine direct pushes.
- Require CI to validate the exact proposed head and merge base; a green run on a superseded SHA is not current evidence.
- Verify effective protection through the GitHub API after configuration and record the rule identifiers and required checks.

This ADR cannot configure repository settings. Until an administrator verifies effective protection, repository governance remains a release blocker. Do not retarget or rebase this stacked Draft automatically to hide intervening main commits; review the base drift and preserve exact-head evidence.

## Non-negotiable invariants

1. Tenant identity comes only from authenticated server-side identity and verified membership. Never trust tenant, owner, client, company, mission, creator or user identifiers from an untrusted request body.
2. Every tenant-owned read, write, search, export, file, job, webhook and asynchronous action is tenant-scoped at the data-access boundary.
3. Parent/child relationships use tenant-consistent foreign keys where applicable. Ambiguous historical rows are quarantined; never assign ownership by guess.
4. Sensitive routes remain fail-closed until authenticated route-level tests prove cross-tenant denial and same-tenant authorization for all supported methods.
5. No runtime DDL. Schema changes are immutable, reviewed migrations applied only to an isolated target after verified backup and explicit approval.
6. No payment, payout, wallet, refund or ledger write is enabled until provider Sandbox end-to-end tests, webhook signature verification, idempotency, transactional accounting, reconciliation and segregation of duties pass.
7. No backup or restore is enabled until a provider-supported consistent snapshot method, encryption, signed manifest, object identity, retention, integrity checks and isolated restore are proven.
8. Nexus Supra preflight logic is not execution authority. High-impact actions require capability checks, fresh signed evidence, replay protection, quorum or designated human approval, revocation checks and immutable audit.
9. Production release requires a separate human GO after security, privacy, legal, operational and recovery evidence is reviewed.

## Current implementation boundary

BELYBUZ catalogue, discovery, idempotency, quota, reservation, creator-offer and creator-acceptance modules are staged capabilities within the PROCHÉLIA/BELYBUZ lineage. Pure preflight tests prove only the tested decision logic. They do not prove route integration, database atomicity, distributed locking, persistent audit, authenticated actor provenance, payment execution or production readiness.

## Release gates

### Gate A — product continuity and controlled integration
- One authoritative inventory of repositories, Workers, D1 databases, R2 buckets, routes, domains, secrets by name only, payment configuration and external integrations.
- Explicit retain/refactor/replace/retire mapping and no unnecessary parallel production resources.
- Existing runtime bindings remain unchanged until a reversible cutover is independently tested and approved.
- Deployment workflows pin immutable commits and keep preview and production environments distinct.

### Gate B — identity and tenant isolation
- Complete table/resource inventory with ownership classification.
- Server-derived tenant context and route-level scope-first queries.
- Cross-tenant IDOR matrix across HTTP methods, nested resources, files, exports, jobs, webhooks and async actions.
- Database constraints and concurrency tests prove isolation.

### Gate C — durable transactional workflows
- Reservation creation/settlement uses atomic compare-and-swap or database transactions; preflight alone is insufficient.
- Idempotency key and payload fingerprint are persisted under a unique tenant/owner constraint.
- Quota and reservation totals are computed from a consistent transactional snapshot.
- Append-only event/audit records are persisted atomically with state transitions.
- Retry, crash, concurrency, expiry, compensation and reconciliation tests pass.

### Gate D — finance and provider
- Payment provider Sandbox end-to-end tests, including signature verification and replay/duplicate webhook cases.
- Integer minor-unit accounting, currency policy, immutable postings, reversal controls and reconciliation.
- Separate approval and evidence for inbound collection versus outbound payout.
- Production payment controls remain disabled until a separately recorded GO.

### Gate E — backup, restore, security and privacy
- Supported consistent snapshot; no table-by-table LIMIT/OFFSET export under concurrent writes.
- Encryption, signed manifest, key lifecycle, EU jurisdiction, retention and deletion evidence.
- Restore into an isolated target and verified integrity/foreign-key checks.
- Threat model, penetration/IDOR tests, privacy review, incident and recovery exercises.

### Gate F — Nexus Supra governance
- Cryptographic source-attestation verification, issuer authority and payload/signature binding.
- Capability-based permissions, revocation, replay protection and bounded autonomy.
- Human approval for financial, legal, identity, safety, moderation escalation and production operations.
- Full append-only decision and action audit.

## Explicit NO-GO conditions

Any unresolved item in Gates A–F is a NO-GO for production. A green build, successful dry-run, passing unit test or Draft PR cannot waive these conditions.

No merge, production deployment, remote migration, R2 write/restore, payment activation, payout or irreversible external action is authorized by this ADR.


## Audit addendum — 2026-12-03 exact-head reconciliation

Read-only GitHub evidence captured during this review:

- Consolidated Draft PR: #739, head `0f2dc842d0cd6a4a22b6f0d06f058fa1b2f81c23`.
- Current `main` observed at `bfd869bfa44c6cd300e13ff89177c230060bbf66`.
- Comparing the PR head to the current `main` reports **diverged**, 600 commits ahead and 2 commits behind, across 214 changed files. The PR's stored base SHA is older and must not be used as a substitute for the live `main` comparison.
- GitHub reports the PR as open, Draft, unmerged and mergeable. Mergeability does not resolve the two-commit divergence and is not release approval.
- The branch endpoint reports `protected: false`, `protection.enabled: false`, and required status-check enforcement `off`. This remains an administrator-owned P0 governance blocker.
- The current `main` tip is a revert of an accidental direct-main addition. Preserve that history; do not rewrite it, retarget the stack, or auto-rebase the consolidated branch to conceal the divergence.
- The exact PR-head CI set at the time of this review completed successfully: Worker build validation, V7 security regression tests, Preview migration SQL tests, and BELYBUZ trust-evidence/key-rotation/retry-approval tests. These results apply only to the exact head above and become stale after any subsequent commit.

Required reconciliation before any merge consideration:

1. An administrator must enable and verify effective branch protection/rulesets on `main`, including required exact-head checks, independent approval, stale-review dismissal, conversation resolution, and restrictions on force-push, deletion, and bypass.
2. Review both commits present on `main` but absent from the Draft branch, including the direct-main change and its revert, and document why the final main state is authoritative.
3. Produce a reviewed successor stack or explicit merge-base plan that preserves all 600 candidate commits and the two mainline commits without silently dropping either side.
4. Re-run every required workflow against the resulting exact candidate SHA and verify the checked-out SHA inside each job.
5. Keep all migration, backup, restore, payment, dispatch, and deployment workflows disabled until separately approved operational evidence exists.

This addendum records observations; it does not change repository settings, resolve divergence, authorize a merge, or grant production approval.


## Audit addendum — 2026-12-03 03:59 CET exact-head refresh

A fresh read-only comparison was performed against the live `main` ref and the open Draft PR metadata:

- PR #739 remains open, Draft, unmerged, and GitHub currently reports it mergeable.
- Exact candidate HEAD remains `68b162e0984b2856e2866ba88647116565767988`.
- Live `main` comparison reports **diverged: 601 commits ahead, 2 commits behind**; merge base remains `27f6d9dc271f29584fcb7e960010ca7a49d86a05`.
- The earlier addendum's 600-ahead figure is superseded by this fresh comparison. The stored PR base SHA is not a substitute for comparing against the live branch.
- Exact-head PR CI for this SHA is confirmed 4/4 successful: BELYBUZ trust-evidence, Worker build, migration SQL, and V7 security.
- The complete paginated changed-file inventory contains 214 paths, with no duplicate path entries and eight workflow files. This is a path inventory only; semantic duplication still requires code-level review.
- Draft chain #740–#748 remains open. #740 is currently non-mergeable; #752 is also open and non-mergeable. Do not infer dependency safety from the mergeable flags of their successors.
- Preserve the two mainline commits and the direct-main-change/revert history. No automatic rebase, retarget, merge, or history rewrite is authorized by this audit.

The repository branch-protection evidence recorded above remains an unresolved administrator-owned P0. This refresh does not modify repository settings or authorize any operational side effect.


## Audit addendum — 2026-12-03 05:04 CET exact-head refresh

Fresh read-only audit against the live `main` ref and current PR metadata:

- PR #739 is open, Draft, unmerged; GitHub currently reports `mergeable: true`.
- Exact candidate HEAD: `ca737644c7631f2759f6aa4af7b64b160a7d1e75`.
- Live `main` comparison reports **diverged: 602 commits ahead, 2 commits behind**. Merge base remains `27f6d9dc271f29584fcb7e960010ca7a49d86a05`.
- Exact-head PR workflows for this SHA are 4/4 successful: BELYBUZ trust-evidence (run 47024156677), Worker build (47024150531), migration SQL (47024150702), and V7 security (47024150548). These results apply only to this exact SHA.
- Complete paginated changed-file inventory: 214 paths, zero duplicate path entries, eight workflow files. This is not proof of semantic deduplication.
- Open Drafts explicitly reviewed in this run: #739–#748 and #752. #740 and #752 are non-mergeable; #741–#748 report mergeable, but their stacked dependencies still require independent review.
- Historical #657–#690 evidence supplied in project context is not treated as current CI evidence for #739.
- The previous addendum's candidate SHA and ahead count are superseded by this refresh.

No rebase, retarget, merge, repository-settings change, dispatch, migration, deployment, payment, or production write was performed. The two mainline commits and direct-main-change/revert history must remain preserved for a reviewed reconciliation plan. Branch protection remains an administrator-owned P0; prior observed settings were disabled and must be rechecked by an authorized administrator before any release consideration.



## Audit addendum — 2026-12-03 05:59 CET exact-head verification

A fresh read-only audit was completed against the live PR #739 head and current `main` comparison:

- PR #739 remains open, Draft, unmerged; GitHub reports `mergeable: true`.
- Exact candidate HEAD: `7301a5c80a3d065ea4e6a006d69d82f306b51892`.
- Live comparison against `main`: **diverged, 603 commits ahead and 2 behind**; merge base `27f6d9dc271f29584fcb7e960010ca7a49d86a05`.
- Exact-head PR CI is confirmed **4/4 successful**: BELYBUZ trust-evidence (run 47032521198), V7 security (47032521163), migration SQL (47032521173), and Worker build (47032521363). All four latest-attempt jobs completed successfully on this exact SHA.
- The compare endpoint reports 214 changed paths; duplicate path entries: 0. Workflow files in the compare inventory: 8 (`.github/workflows/apply-preview-d1-migrations.yml`, `.github/workflows/backup-preview-d1-to-r2-eu.yml`, `.github/workflows/belybuz-clean-trust-evidence-key-rotation.yml`, `.github/workflows/deploy-preview-worker-manual.yml`, `.github/workflows/migration-sql-tests.yml`, `.github/workflows/restore-preview-r2-backup-isolated-test.yml`, `.github/workflows/v7-security-tests.yml`, `.github/workflows/worker-build-validation.yml`). Path uniqueness does not establish semantic deduplication.
- Open Draft PR search returned the maximum 100 entries and is therefore truncated; it is not an exhaustive inventory. Specifically re-fetched #740–#748 and #752: #740 and #752 are non-mergeable; #741–#748 report mergeable. Their stacked dependencies are not thereby proven safe or independently releasable.
- Historical green evidence for other PRs remains separate and is not substituted for this exact-head evidence.

No merge, rebase, retarget, repository-settings change, dispatch, migration, deployment, payment, transfer, or production write was performed. The two mainline commits and direct-main-change/revert history remain preserved for a reviewed reconciliation plan. Branch protection remains an administrator-owned P0; this run did not change or independently verify effective rulesets. Continue Draft/sandbox-only work.
