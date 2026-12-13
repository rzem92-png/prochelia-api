# BELYBUZ — Identity, workspace and migration inventory

Status: source-code inventory on branch `belybuz/immersive-experience-platform-20261213`. This is not a live D1 inspection and does not prove the deployed Preview or Production schema.

## Scope inspected

- `src/index.js`
- The full `migrations/` directory listing.
- The full `migrations-preview-canonical/` directory listing (0000 through 0022).
- `migrations/0001_core_business_schema.sql`
- Both `migrations/0005_*.sql` files.
- `migrations/0006_belybuz_agent_company.sql`
- `migrations-preview-canonical/0000_auth_foundation.sql`
- `migrations-preview-canonical/0006_copilot_schema.sql`
- `migrations-preview-canonical/0007_trust_passport_schema.sql`
- `migrations-preview-canonical/0009_finance_workspace_schema.sql`
- `migrations-preview-canonical/0016_security_identity_schema.sql`
- `migrations-preview-canonical/0018_consolidated_business_schema.sql`
- `migrations-preview-canonical/0021_supra_audit_events.sql`
- `migrations-preview-canonical/0022_supra_persisted_approvals.sql`
- `wrangler.jsonc` and `wrangler.preview-migrations.jsonc`.

## Evidence and findings

### Authentication and identity

The inspected `src/index.js` authenticates a session by hashing the session cookie, joining `sessions.user_id` to `users.id`, checking expiry and active user status, and returning a safe user plus session metadata.

The inspected session resolver does not return a tenant, workspace, organization membership or workspace role. The global `requireRole` helper checks `auth.user.role`; it is not a tenant/workspace authorization check.

### Core business entities

Migration `0001_core_business_schema.sql` defines:
- `clients` with a unique `user_id` foreign key to `users`.
- `intervenants` with a unique `user_id` foreign key to `users`.
- `missions` linked to client, intervenant and prestation records.
- Supporting business tables including prestations, tarifs, paiements, disponibilites, evaluations, documents, conflits and journal.

This migration does not define canonical organizations, workspaces, tenant memberships, workspace memberships, invitations, membership roles or membership revocation records.

### Additional canonical Preview schema

The separate `migrations-preview-canonical/` directory contains migrations `0000` through `0022`. This is the configured canonical migration directory in `wrangler.preview-migrations.jsonc`, whose D1 binding is `PREVIEW_DB`; `wrangler.jsonc` also contains a Preview D1 configuration. This is configuration evidence only, not a live database inspection.

Relevant findings:
- `0000_auth_foundation.sql` defines users and sessions; no organization/workspace membership relation appears in that file.
- `0009_finance_workspace_schema.sql` defines finance workspace entries, exports and resolution cases keyed to `user_id` and `role`. The word “workspace” here does not establish organization membership or workspace access control.
- `0016_security_identity_schema.sql` defines identity verification, trusted devices and mission-security records; no organization/workspace membership relation appears in the inspected statements.
- `0018_consolidated_business_schema.sql` defines `business_profiles` with `owner_user_id`, plus business/operational records. An owner field is not a membership table and does not by itself define multi-member access, roles, invitation or revocation semantics.
- `0022_supra_persisted_approvals.sql` defines approval requests with a `tenant_id`, requester, votes and events. It persists approval workflow records but does not define the authoritative mapping from users to tenants/workspaces.
- `0006_copilot_schema.sql`, `0007_trust_passport_schema.sql` and `0021_supra_audit_events.sql` include user/role or actor audit fields but no membership resolver.

No canonical organization/workspace membership table was identified in the inspected canonical migration files. A complete live Preview D1 schema check remains outstanding.

### Agent persistence schema

Migration `0006_belybuz_agent_company.sql` in the separate `migrations/` directory defines agent task, decision and audit-event tables with `tenant_id` fields. It does not define how a user is authorized to act in a tenant or workspace. The tenant columns alone are not proof of membership or isolation.

### Payment migration ambiguity

The inspected directory contains two different files with the same numeric prefix:
- `0005_payment_processor_schema.sql`
- `0005_payment_runtime_schema.sql`

They overlap on several payment tables but are not identical; the runtime variant additionally defines wallet and wallet-ledger structures, while the processor variant states that the wallet ledger is created by migration 0004. This naming and schema overlap requires migration-runner/order/history review before any migration is applied. Do not infer the effective deployed schema from filenames alone.

The legacy `migrations/` directory listing on this branch showed migrations 0001 through 0006, with the duplicate 0005 prefix. The distinct `migrations-preview-canonical/` directory contains 0000 through 0022 and is configured for the Preview migrations Wrangler file. These are two separate migration sets with different purposes and histories; do not combine or execute them blindly.

## Safe conclusion

There is no source evidence in the inspected migration files for a canonical tenant/workspace membership model. There are business profile owners, user-scoped finance workspace records and tenant-scoped approval/task records, but none is a complete user-to-tenant/workspace membership authority. Do not invent membership or infer it from global user roles, client/intervenant identifiers, business profile ownership, caller-supplied tenant IDs, or payment ownership.

The recently added `resolveAuthorizedTenantContext` is only a fail-closed contract helper. It accepts a trusted server-side membership lookup callback; it is not wired to a real membership table or route. Agent task creation now expects a membership-verified actor context, but no production caller can safely supply that context until the authoritative data model is established and integrated.

## Required next steps — read-only first

1. Inspect the migration runner and schema version records for the configured `migrations-preview-canonical/` set.
2. Inspect the actual Preview D1 schema using a strictly read-only query path; do not run migrations or writes.
3. Reconcile the legacy `migrations/` files and duplicate 0005 prefixes; establish whether that directory is used by any active workflow.
4. Confirm whether any membership model exists in the live Preview schema or external identity provider.
5. If none exists, prepare a separate additive migration proposal with explicit backfill, unique constraints, indexes, role semantics, invitation, revocation and rollback design. Do not apply it until reviewed and approved.
6. Implement membership resolution from the authoritative server-side source, then wire a read-only route first.
7. Add negative cross-tenant and cross-workspace tests before any write route or agent runtime is enabled.

## Release gate

Identity/workspace isolation remains P0 and NO-GO. Do not enable agent task writes, mission writes, financial writes, public LIVE publishing or production deployment on the basis of this inventory alone.

No D1/R2 remote operation, migration, production resource change, secret change, PR merge or deployment was performed for this inventory.
