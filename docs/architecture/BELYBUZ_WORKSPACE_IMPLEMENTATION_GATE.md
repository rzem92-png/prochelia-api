# BELYBUZ — Workspace implementation gate

Status: **BLOCKED FOR API IMPLEMENTATION — evidence required**

Date: 2026-12-13

## Decision

Do not add workspace CRUD routes or workspace membership tables until the canonical authentication and tenant model are reconciled. The current repository contains more than one authorization pattern. Choosing one by inference would create a risk of bypassing existing access controls or creating a second tenant identity system.

## Verified repository evidence

1. The main Worker entry point `src/index.js` authenticates a session by reading the HttpOnly `prochelia_session` cookie, hashing the token, joining `sessions` to `users`, checking expiry and active user status, and returning a safe user plus session metadata.
2. The same file has a legacy `requireRole(auth, roles)` helper based on `auth.user.role`. This is a global role check, not evidence of workspace membership.
3. The V7 route adapter `src/v7-routes.js` receives the authenticated context from its caller. Some endpoints explicitly require an authenticated user and the global `gerante` role; many validation endpoints are public input validators. This adapter does not establish a workspace-scoped authorization model.
4. The accounting module contains tenant-scoped queries using `auth.tenant.id`, including entity reads and writes filtered by `tenant_id`. This is a useful isolation pattern, but it does not prove that the main session resolver supplies or validates `auth.tenant` for all routes.
5. The canonical migration `migrations-preview-canonical/0022_supra_persisted_approvals.sql` defines tenant-bound approvals, but it is not a workspace membership schema and cannot be repurposed as one.

## Required evidence before implementation

- Identify the single canonical auth resolver used by the Worker dispatcher for every protected API route.
- Trace exactly how `auth.tenant.id` is derived, validated, and bound to the authenticated user; document any owner/member relationship and role semantics.
- Identify existing tenant, organization, workspace, membership, invitation, suspension and audit tables across canonical migrations. Do not infer their existence from documentation alone.
- Confirm the migration ordering and test harness used for the Preview canonical database.
- Define whether one tenant can own multiple creator workspaces, and how an individual can belong to multiple workspaces without crossing tenant boundaries.
- Add negative tests proving that a valid session from tenant A cannot read, mutate, enumerate, invite into, or infer identifiers belonging to tenant B.
- Add role matrix tests for owner, administrator, creator, editor, moderator, finance, analyst and read-only collaborator; deny by default.

## Implementation boundary

Until those checks pass:
- no workspace table or migration;
- no workspace create/update/invite routes;
- no fallback to caller-supplied tenant, role, owner or membership identifiers;
- no route that accepts a workspace ID without resolving it through the authenticated tenant scope;
- no remote D1 operation and no production deployment.

## Safe next implementation slice

After evidence is complete, implement read-only workspace discovery first, using the canonical auth resolver and a tenant-scoped query. Then add lifecycle writes behind explicit authorization, idempotency, audit, concurrency and rollback tests. Invitation delivery and external notifications remain separate integrations.

## Acceptance criteria

1. Unauthenticated request returns 401.
2. Authenticated user without workspace membership cannot read workspace metadata (404 or 403 according to the established disclosure policy).
3. Cross-tenant IDs never return records or reveal existence.
4. All list endpoints have bounded pagination and deterministic ordering.
5. Membership revocation takes effect on the next authorized request.
6. Every lifecycle mutation records actor, tenant, workspace, action, result and timestamp in an append-only audit trail.
7. Concurrent invitation acceptance/revocation cannot produce duplicate or orphaned memberships.
8. No schema mutation is performed by a read-only GET route.
9. Tests run against an isolated local/Preview fixture and never against production data.

This document records a deliberate security stop, not a claim that workspace APIs are implemented.
