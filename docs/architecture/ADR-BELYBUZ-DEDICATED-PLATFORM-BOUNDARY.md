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
