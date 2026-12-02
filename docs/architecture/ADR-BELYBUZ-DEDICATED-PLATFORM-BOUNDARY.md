# ADR — BELYBUZ platform boundary and controlled activation

- Status: proposed; not an approval to deploy or merge
- Date: 2026-12-02
- Scope: BELYBUZ only
- Repository currently carrying the work: `rzem92-png/prochelia-api`

## Context

BELYBUZ work is currently carried in a repository whose name and existing Worker configuration are PROCHÉLIA-oriented. This is not proof that BELYBUZ has an independently deployed backend, isolated database, isolated secrets, isolated storage, or independent operational boundary.

BELYBUZ requires a platform boundary that prevents accidental reuse of PROCHÉLIA production resources, tenant data, payment configuration, backups, or deployment credentials.

## Decision proposed

Treat BELYBUZ as a separate platform and deployment target. Until a separately approved architecture and environment exist, the current repository is a development and audit carrier only. Do not infer platform independence from folder names, workflow names, feature flags, generated Wrangler configuration, or green CI.

The future dedicated boundary must explicitly define:
- repository ownership, branch protection, release authority and signed build provenance;
- independent Cloudflare account/environment or independently scoped Worker, D1, R2, secrets and service bindings;
- independent tenant identity, membership, authorization and audit-event model;
- data classification, residency, retention, deletion, export and incident procedures;
- payment provider account, webhook secrets, ledger, reconciliation and payout permissions;
- Nexus Supra identity, signing keys, trust roots, revocation, capabilities, approvals and append-only audit;
- observability, alerting, rate limits, disaster recovery and tested restore objectives.

## Repository governance blocker — observed 2026-12-02

The GitHub API reported the repository's `main` branch as **not protected** (`protected: false`; protection endpoint metadata showed enforcement disabled). The current clean Draft branch also has two commits of base drift relative to the live `main` tip. The live tip contains a revert titled "Revert accidental direct-main addition of BELYBUZ acceptance preflight". This is evidence of an actual direct-main change/revert event, not merely a theoretical risk.

Required administrative remediation, outside this Draft PR:
- Enable branch protection or an equivalent repository ruleset for `main`.
- Require pull requests, at least one independent approval, dismissal of stale approvals after new commits, and required status checks on the latest commit.
- Require conversation resolution and prevent force pushes and branch deletion.
- Restrict bypass permissions to a documented break-glass role; prohibit routine direct pushes.
- Require CI to validate the exact proposed head and the merge base; do not treat a green run on a superseded SHA as current evidence.
- Verify the ruleset through the GitHub API after configuration and record the effective rule identifiers and required checks.

This ADR cannot configure repository settings. Until an administrator verifies effective protection, repository governance remains a release blocker. Do not retarget or rebase this stacked Draft automatically to hide the observed two-commit drift; review the intervening main commits and preserve the branch's exact-head evidence.

## Non-negotiable isolation invariants

1. A tenant is derived only from authenticated server-side identity and verified membership. Never trust tenant, owner, client, company, mission, creator or user identifiers supplied in an untrusted request body.
2. Every tenant-owned read, write, search, export, file, job, webhook and asynchronous action is tenant-scoped at the data-access boundary.
3. Parent/child relationships use tenant-consistent foreign keys where applicable. Ambiguous historical rows are quarantined; never assign them to a tenant by guess.
4. Sensitive routes remain fail-closed until real route-level tests prove cross-tenant denial and same-tenant authorization for all supported methods.
5. No runtime DDL. Schema changes are immutable, reviewed migrations applied only to an isolated target after a verified backup and explicit approval.
6. No payment, payout, wallet, refund or ledger write is enabled until provider sandbox end-to-end tests, webhook signature verification, idempotency, transactional accounting, reconciliation and segregation of duties pass.
7. No backup or restore is enabled until the provider-supported consistent snapshot method, encryption, signed manifest, object identity, retention, integrity checks and isolated restore are proven.
8. Nexus Supra preflight logic is not execution authority. High-impact actions require capability checks, fresh signed evidence, replay protection, quorum or designated human approval, revocation checks and immutable audit.
9. Production release requires a separate human GO after security, privacy, legal, operational and recovery evidence is reviewed.

## Current repository status

The following BELYBUZ modules are pure preflight/state-decision code and are not, by themselves, a live service:
- catalogue/request discovery;
- scoped idempotency decision;
- bounded quota evaluation;
- tenant-scoped reservation eligibility;
- reservation settlement transition decision;
- creator-offer transparency;
- creator acceptance disclosure/consent preflight.

The associated tests are wired into the BELYBUZ CI workflow. Passing tests prove only the tested pure logic and CI execution on the recorded commit. They do not prove route integration, database atomicity, distributed locking, persistent audit, authenticated actor provenance, payment execution, or production readiness.

## Release gates

### Gate A — platform boundary
- Dedicated BELYBUZ runtime, account/resource inventory and secret isolation documented and independently reviewed.
- No PROCHÉLIA production D1/R2/Worker identifiers or credentials reused by accident.
- Deployment workflow pins immutable commit and environment; preview and production are distinct.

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
- Payment provider sandbox end-to-end tests, including signature verification and replay/duplicate webhook cases.
- Integer minor-unit accounting, currency policy, immutable postings, reversal controls and reconciliation.
- Separate approval and evidence for inbound collection versus outbound payout.
- Production payment controls remain disabled until a separately recorded GO.

### Gate E — backup, restore, security and privacy
- Supported consistent snapshot; no table-by-table LIMIT/OFFSET export under concurrent writes.
- Encryption, signed manifest, key lifecycle, EU residency proof, retention and deletion.
- Restore into isolated target and verified integrity/foreign-key checks.
- Threat model, penetration/IDOR tests, privacy review, incident and recovery exercises.

### Gate F — Nexus Supra governance
- Cryptographic source attestation verification, issuer authority and payload/signature binding.
- Capability-based permissions, revocation, replay protection and bounded autonomy.
- Human approval for financial, legal, identity, safety, moderation escalation and production operations.
- Full append-only decision and action audit.

## Explicit NO-GO conditions

Any unresolved item in Gates A–F is a NO-GO for production. A green build, a successful dry-run, a passing unit test, a Draft PR, or a proposed ADR cannot waive these conditions.

No merge, production deployment, remote migration, R2 write/restore, payment activation, payout, or irreversible external action is authorized by this document.
