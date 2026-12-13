# BELYBUZ — Workspace identity, membership and lifecycle contract

Status: architecture contract proposal. This document does not add routes, migrations, tables or production behavior. It must be reconciled with the canonical identity, tenant and authorization implementation before code changes.

## 1. Purpose

Define the secure boundary for adaptive workspaces shared by creators, organizers, businesses, educators, makers and collaborators. A workspace is a tenant-scoped collaboration container; it is not itself proof of identity, ownership, payment eligibility or permission.

The existing tenant model is authoritative. New workspace features must reuse it rather than invent a parallel tenant identifier or role system.

## 2. Identity and scope resolution

For every request:
1. Authenticate the caller using the existing supported session/token mechanism.
2. Resolve the caller's active account and server-side tenant memberships.
3. Resolve the target workspace using both workspace identifier and authorized tenant scope.
4. Load current membership and permission assignments from authoritative storage.
5. Apply resource-level authorization for the requested action.
6. Record a minimal audit event for security-relevant changes.

Never trust tenant, owner, creator, role, membership status or permission values supplied by the browser. Do not authorize from a cached client-side role. If tenant or membership resolution is ambiguous, stale or unavailable, fail closed.

A cross-tenant resource lookup must not disclose whether the foreign workspace exists. Use consistent not-found/forbidden behavior according to the existing API convention and threat model.

## 3. Workspace resource

A workspace has:
- immutable internal identifier;
- tenant scope inherited from the canonical tenant model;
- owner/member references resolved from existing identity records;
- profile type from an allowlist: GAME, EVENT, FILM, MUSIC, BUSINESS, LEARNING, MAKER, CUSTOM;
- bounded display name and description;
- locale and timezone where applicable;
- lifecycle state: draft, active, suspended, archived;
- catalogue version and normalized module composition;
- created/updated timestamps and actor references.

Do not store provider secrets, payment credentials, full identity documents, card data or unnecessary personal data in workspace metadata.

## 4. Membership and role model

Workspace membership is distinct from tenant membership. A tenant member may have no access to a particular workspace.

Suggested workspace-level roles are illustrative and must map to existing canonical permission identifiers:
- owner: manages workspace membership and configuration, subject to tenant policy;
- administrator: manages assigned workspace operations, but cannot change ownership or payout destination by default;
- editor: edits assigned content and project configuration;
- producer/organizer: manages assigned event production tasks;
- finance_viewer: reads permitted financial summaries, not payout credentials or payment instruments;
- moderator: handles scoped reports and moderation queues;
- analyst: reads approved aggregate metrics;
- viewer: read-only access to explicitly shared resources.

Avoid a single broad administrator permission where separate actions can be scoped. Role changes, invitations, ownership transfer and removal require re-authentication or step-up authentication where supported, explicit confirmation and audit events.

## 5. Proposed route contract

These route names are proposals only. Before implementation, compare them with existing route registration and authorization helpers to avoid duplicate or conflicting endpoints.

### Read and create
- GET /api/v1/workspaces — list only workspaces visible to the authenticated caller; cursor pagination and bounded page size.
- POST /api/v1/workspaces — create a draft workspace in a tenant where the caller has the required create permission.
- GET /api/v1/workspaces/{workspace_id} — read a workspace after tenant and membership authorization.

### Update and lifecycle
- PATCH /api/v1/workspaces/{workspace_id} — update allowlisted metadata using optimistic concurrency/version checks.
- POST /api/v1/workspaces/{workspace_id}/activate — activate only after required profile, owner and module checks.
- POST /api/v1/workspaces/{workspace_id}/archive — archive with explicit impact summary; never delete accounting, legal, trust or rights records.

### Membership
- GET /api/v1/workspaces/{workspace_id}/members — list only fields needed for collaboration.
- POST /api/v1/workspaces/{workspace_id}/invitations — create a scoped, expiring invitation.
- POST /api/v1/workspaces/{workspace_id}/invitations/{invitation_id}/accept — accept only for the authenticated invited identity.
- PATCH /api/v1/workspaces/{workspace_id}/members/{member_id} — change allowlisted role/permissions with authorization and audit.
- DELETE /api/v1/workspaces/{workspace_id}/members/{member_id} — revoke workspace access; preserve historical attribution.

Every route needs an explicit method/path allowlist, schema validation, rate limits, CSRF/origin protection where applicable, audit policy and negative authorization tests.

## 6. Invitations

Invitation tokens must be cryptographically random, single-use, short-lived, stored only as a hash, bound to workspace, tenant, intended recipient where collected, role and permission set. The invitation must not grant access before acceptance by the intended authenticated identity. Revoke tokens on role changes, owner changes, workspace suspension or expiry. Do not expose raw tokens in logs or analytics.

Invitations must not be used to enumerate user accounts. Responses should avoid confirming whether an email address already has an account.

## 7. Concurrency and idempotency

- Mutating requests use an explicit version/ETag or equivalent optimistic concurrency mechanism.
- Invitation creation and acceptance use idempotency keys.
- Membership changes are atomic with audit events.
- Concurrent owner transfers must serialize and preserve exactly one valid owner according to policy.
- Revocation takes effect on the server immediately; cached client screens cannot retain access.
- Background tasks re-check current membership and permission at execution time, not only at enqueue time.

## 8. Suspension and archive

Suspension blocks new writes and external side effects while preserving authorized read access needed for appeals, support and legal obligations. Archive disables ordinary editing and new commercial actions but does not silently erase orders, ledgers, rights evidence, moderation records or audit history.

Deletion and erasure are separate governed workflows with legal basis, retention exceptions, tenant-wide impact analysis and verifiable completion. A user-facing "delete workspace" action must never cascade blindly into financial or legal records.

## 9. Audit and privacy

Record security-relevant events: creation, activation, profile change, module composition change, invitation, acceptance, role change, revocation, suspension, archive and ownership transfer.

Audit records should include actor, tenant/workspace scope, action, resource reference, timestamp, outcome, correlation ID and policy/version reference. Avoid storing invitation secrets, full request bodies or unnecessary personal data. Audit access itself must be permissioned and monitored.

## 10. Required negative and resilience tests

- Authenticated user from another tenant cannot enumerate or read workspace details.
- Tenant member without workspace membership cannot access private workspace resources.
- Forged tenant_id, owner_id, member_id, role or permission in the request body cannot elevate access.
- Editor cannot invite members or grant roles unless explicitly permitted.
- Finance viewer cannot alter offers, fees, payout destinations or refunds.
- Invitation cannot be accepted by a different identity or used twice.
- Expired/revoked invitation fails closed.
- Revoked member cannot continue a queued mutation after revocation.
- Stale version update returns a conflict and does not overwrite newer changes.
- Concurrent ownership transfer cannot create zero or multiple owners.
- Suspended workspace rejects new commercial and publishing actions.
- Archive preserves financial, rights, trust and audit records.
- Failure to write the audit event prevents the protected mutation from being treated as successful where the audit is a required invariant.
- Rate limits and enumeration protections apply to list, invitation and membership endpoints.

## 11. Implementation sequence

1. Inspect and document the canonical tenant/session/membership helpers and existing route conventions.
2. Map workspace permissions onto the existing authorization registry.
3. Add read-only workspace discovery tests using synthetic tenant fixtures.
4. Implement draft create/read/update with strict server-derived tenant scope.
5. Add membership read and invitations only after token storage, expiry and anti-enumeration review.
6. Add lifecycle transitions and archive/suspension controls.
7. Run tenant-isolation, concurrency, CSRF/origin, rate-limit and audit failure tests.
8. Reconcile schema and migration lineage before authoring any migration.
9. Validate on isolated Preview fixtures and qualified backup/restore before remote schema operations.

## 12. Explicit non-goals

This contract does not authorize public workspace discovery, cross-tenant collaboration, anonymous invitations, automatic ownership transfer, autonomous permission grants, payment/payout access, irreversible deletion, production deployment or remote D1/R2 operations.
