# BELYBUZ — Identity, workspace and migration inventory

Status: source-code inventory on branch `belybuz/immersive-experience-platform-20261213`. This is not a live D1 inspection and does not prove the deployed Preview or Production schema.

## Scope inspected

- `src/index.js`
- `migrations/0001_core_business_schema.sql`
- `migrations/0005_payment_processor_schema.sql`
- `migrations/0005_payment_runtime_schema.sql`
- `migrations/0006_belybuz_agent_company.sql`
- Repository `migrations/` directory listing at the inspected branch head.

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

### Agent persistence schema

Migration `0006_belybuz_agent_company.sql` defines agent task, decision and audit-event tables with `tenant_id` fields. It does not define how a user is authorized to act in a tenant or workspace. The tenant columns alone are not proof of membership or isolation.

### Payment migration ambiguity

The inspected directory contains two different files with the same numeric prefix:
- `0005_payment_processor_schema.sql`
- `0005_payment_runtime_schema.sql`

They overlap on several payment tables but are not identical; the runtime variant additionally defines wallet and wallet-ledger structures, while the processor variant states that the wallet ledger is created by migration 0004. This naming and schema overlap requires migration-runner/order/history review before any migration is applied. Do not infer the effective deployed schema from filenames alone.

The directory listing on this branch showed migrations 0001 through 0006, with the duplicate 0005 prefix. No 0007+ migration was present in that listing at the time of inspection. This finding applies only to the inspected branch directory, not necessarily to another branch or a deployed database.

## Safe conclusion

There is no source evidence in the inspected files for a canonical tenant/workspace membership model. Do not invent one, infer it from global user roles, client/intervenant identifiers, caller-supplied tenant IDs, or payment ownership.

The recently added `resolveAuthorizedTenantContext` is only a fail-closed contract helper. It accepts a trusted server-side membership lookup callback; it is not wired to a real membership table or route. Agent task creation now expects a membership-verified actor context, but no production caller can safely supply that context until the authoritative data model is established and integrated.

## Required next steps — read-only first

1. Inspect the complete migration history, migration runner configuration and schema version records on the intended Preview branch.
2. Inspect the actual Preview D1 schema using a strictly read-only query path; do not run migrations or writes.
3. Reconcile the duplicate 0005 migration files against migration history and deployed schema.
4. Identify whether a canonical organization/workspace membership model already exists outside the inspected migration directory or in the deployed schema.
5. If none exists, prepare a separate additive migration proposal with explicit backfill, unique constraints, indexes, role semantics, revocation, invitation and rollback design. Do not apply it until reviewed and approved.
6. Implement membership resolution from the canonical server-side source, then wire a read-only route first.
7. Add negative cross-tenant and cross-workspace tests before any write route or agent runtime is enabled.

## Release gate

Identity/workspace isolation remains P0 and NO-GO. Do not enable agent task writes, mission writes, financial writes, public LIVE publishing or production deployment on the basis of this inventory alone.

No D1/R2 remote operation, migration, production resource change, secret change, PR merge or deployment was performed for this inventory.
