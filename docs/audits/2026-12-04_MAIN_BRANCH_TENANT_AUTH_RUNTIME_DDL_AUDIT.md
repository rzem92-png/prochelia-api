# BELYBUZ — Main-branch code audit: tenant isolation, auth and runtime DDL

Audit date: 2026-12-04
Repository: rzem92-png/prochelia-api
Reference: main at the read-only inspection performed for this report.
Status: evidence-backed audit note; no source code, D1 data, secrets, or deployment were changed.

## Executive decision

P0 remains NO-GO for real multi-company operations and all money movement. The main-branch code and canonical migration files confirm that the product has a user/session authentication foundation and global roles, but the inspected schema does not yet establish a complete tenant membership/ownership model. In addition, the Worker contains a runtime schema-creation helper for operational tables. These are separate concerns and must be fixed in a controlled sequence.

## Evidence 1 — Authentication is session-based, but authorization is global-role based

In `src/index.js`:
- `getSessionUser()` reads the HttpOnly session cookie, hashes it and joins `sessions` to `users` (around lines 145–177).
- `requireRole(auth, roles)` checks `auth.user.role` against a global list (around lines 180–183).
- `requireAuthRole()` repeats a global role check (around lines 1400 onward in the inspected source).

This is useful authentication groundwork. It is not tenant membership authorization. A global role such as `gerante`, `client` or `intervenant` cannot on its own establish which company a user may access, which role they hold within that company, whether the membership is suspended/revoked, or whether the requested object belongs to that company.

The inspected session query checks token hash, expiry and active user status. A separate explicit session revocation/status check was not evident in the inspected query; verify the sessions schema and all logout/revocation paths before making a final finding.

## Evidence 2 — Canonical migrations define users and business objects, but not a tenant membership graph

Inspected canonical migration files:
- `0000_auth_foundation.sql`: creates `users` and `sessions`.
- `0001_core_business_schema.sql`: creates `clients`, `intervenants`, `prestations`, `missions`, `tarifs`, `paiements`, `disponibilites`, `evaluations`, `documents`, `conflits` and `journal`. The client and intervenant rows link to `users`; missions link to client/intervenant/service records.
- `0016_security_identity_schema.sql`: identity verification, trusted devices, mission security and security audit tables.
- `0018_consolidated_business_schema.sql`: creates `business_profiles` with `owner_user_id`, plus operational, commercial, complaint and accounting tables.

The inspected canonical migration inventory runs through `0022_supra_persisted_approvals.sql`. No `tenants` or `tenant_memberships` table appeared in the inspected canonical migration definitions. The live Preview schema audit previously recorded in issue #830 also did not show a tenant/membership table and found no tenant key in the inspected `missions` columns.

A `business_profiles.owner_user_id` field is not a substitute for a membership graph. Before implementation, map every resource and determine whether users, clients and intervenants may participate in multiple businesses.

## Evidence 3 — Mission writes are currently fail-closed

The inspected `src/index.js` contains an explicit disabled mission-write path:
- `missionsSchema()` reports `write_enabled: false`.
- `postMissions()` returns a disabled response pending authentication/RBAC/idempotency and business checks.
- The API issue and PR #834 separately document the payment guard.

Preserve this behavior until tenant-scoped authorization and the full mission lifecycle are proven. Do not remove the guard merely to make the UI appear functional.

## Evidence 4 — Runtime DDL remains in the Worker

The inspected `src/index.js` defines `ensureConsolidatedSchema(env)` (around lines 1350–1390). It executes multiple `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` statements at runtime, then inserts default platform settings.

The canonical migration `0018_consolidated_business_schema.sql` already defines many of the same tables. This creates a schema-governance concern:
- migration history is not the sole source of schema truth;
- application requests may attempt DDL;
- runtime behavior can diverge from Preview/Production migration lineage;
- schema readiness and deployment safety become harder to prove.

Before removing or changing this helper, trace every caller, route and compatibility dependency. Then move schema ownership to reviewed migrations, add a read-only readiness check, and test fresh database, existing Preview database, restore and rollback scenarios. Do not blindly delete the helper or execute DDL remotely.

## Required implementation order

1. Build a full table/resource relationship inventory from canonical migrations and current Preview schema (structure only; no business rows).
2. Confirm identity table keys and session revocation semantics.
3. Define tenant, membership and role/permission schema; design deterministic backfill and quarantine for ambiguous records.
4. Implement one server-side tenant-context resolver and permission service.
5. Convert every list, read, create, update, delete, export, aggregate, background job and webhook to tenant-scoped authorization.
6. Add adversarial two-tenant tests, role-escalation tests, suspended/revoked membership tests, IDOR tests and no-write assertions.
7. Remove runtime DDL only after caller inventory and migration/readiness replacement are tested.
8. Keep mission creation, settlement, payouts and Stripe Live disabled until atomic ledger and verified PSP E2E are independently proven.

## NEXUS SUPRA work order

- Reconcile this audit against the latest HEAD of all relevant open PRs, not just main.
- Avoid duplicate branches/PRs; use the existing BELYBUZ workstream and central issue #830.
- Produce a route-by-route authorization matrix and table ownership map.
- Implement a small, isolated Preview-only code change after verifying actual schema and tests.
- Run exact-commit CI and synthetic two-tenant tests; publish SHA, logs, test names, results and residual risks.
- Investigate the frontend Wrangler/Pages warning separately; do not combine unrelated changes.
- Continue Stripe in Sandbox only and R2 restore tests in a disposable environment.

## Guardrails

No merge, Production deployment, remote migration, secret/permission change, customer-data access, live charge, transfer, refund, payout or Stripe Live activation is authorized by this audit. Founder approval is required for each sensitive release action. NEXUS SUPRA is a supervised executive copilot/orchestration system, not a claim of sentience, quantum hardware or unrestricted account authority.
