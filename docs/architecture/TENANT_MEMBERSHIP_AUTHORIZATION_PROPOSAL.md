# BELYBUZ — Tenant & Membership Authorization Proposal

Status: design proposal only. NOT an executable migration. No database changes have been made.
Target: D1 / SQLite. Must be reconciled with the exact current schema and migration lineage before implementation.

## 1. Why this is P0

The inspected D1 Preview schema currently exposes:
- `business_profiles(id, kind, display_name, owner_user_id, status, created_at, updated_at)`
- `missions(id, client_id, intervenant_id, prestation_id, start_at, end_at, address, price_client, price_intervenant, commission, status, created_at, updated_at)`
- `clients` and `intervenants` without a tenant/membership relationship in the inspected columns.

The Preview inventory did not show a canonical `tenants` or `tenant_memberships` table. An `owner_user_id` column alone cannot represent multiple users, role changes, suspension, revocation, invitations, or auditable membership lifecycle.

## 2. Security invariants

1. Tenant identity is resolved on the server from the authenticated session and active membership, never trusted from a request body, query parameter, URL, or browser storage.
2. Every tenant-scoped read and write checks both object ownership and active membership on the server.
3. Roles are tenant-scoped, not global role strings supplied by the client.
4. Suspended, revoked, expired, or deleted memberships deny access immediately.
5. Every sensitive mutation records actor, tenant, action, object type/id, timestamp, and correlation ID in an append-only audit trail.
6. Cross-tenant access returns a non-enumerating denial (consistent 404/403 policy) and never leaks whether another tenant's object exists.
7. Background jobs and webhook handlers must carry a server-verified tenant/object association; they must not trust tenant IDs from untrusted metadata.
8. Payment state changes require both tenant authorization and the atomic ledger/PSP invariants already identified in the payment audit.

## 3. Proposed additive data model (illustrative SQL — do not run)

The exact names, user table, ID formats, timestamp conventions, foreign-key behavior, and index conventions must be reconciled with the current schema before a migration is authored.

```sql
CREATE TABLE tenants (
  id TEXT PRIMARY KEY,
  legal_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','suspended','closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE tenant_memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN (
    'owner','admin','manager','finance','operator','support','viewer'
  )),
  status TEXT NOT NULL CHECK (status IN (
    'invited','active','suspended','revoked'
  )),
  invited_by_user_id TEXT REFERENCES users(id),
  activated_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, user_id)
);

CREATE INDEX idx_tenant_memberships_user_status
  ON tenant_memberships(user_id, status, tenant_id);

CREATE INDEX idx_tenant_memberships_tenant_status_role
  ON tenant_memberships(tenant_id, status, role);

CREATE TABLE tenant_audit_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  actor_user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  correlation_id TEXT,
  details_redacted_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_tenant_audit_events_tenant_created
  ON tenant_audit_events(tenant_id, created_at);
```

Important: the `users` table name and its actual primary key have not yet been verified in this proposal. Do not copy/paste this SQL into a migration until the actual identity schema and all naming conventions are checked.

## 4. Relationship strategy

Do not blindly add nullable tenant columns to every table and assume that this provides security. First map ownership and cardinality:
- `business_profiles`: determine whether each profile becomes one tenant or whether a tenant can own multiple profiles. Preserve existing records and map `owner_user_id` through a reviewed backfill.
- `clients` / `intervenants`: determine whether people can belong to multiple tenants; if yes, use explicit tenant-scoped association tables rather than a single owner column.
- `missions`: establish tenant ownership from trusted server-side relationships among client, intervenant, prestation and business; reject inconsistent combinations.
- `documents`, `complaints`, `contracts`, `expenses`, `wallets`, `ledger`, `payment_accounts`: map each object to exactly one authorized tenant or a separately documented platform scope.
- Platform operators/support: use explicit audited platform-level grants, separate from tenant membership, with least privilege and time-limited elevation.

## 5. Server authorization contract

Every route should use a single server-side authorization service with an interface conceptually equivalent to:

```ts
resolveTenantContext(session, requestedResource)
requireTenantPermission(context, permission, resource)
recordTenantAudit(context, action, resource)
```

These are interface names for design, not existing functions. The implementation must:
1. Validate the session from the server-owned HttpOnly session cookie.
2. Resolve the requested resource by ID using a tenant-scoped query, not fetch-then-check from a global query.
3. Confirm tenant status and membership status at request time.
4. Evaluate the minimum required permission for the operation.
5. Apply the mutation and audit record atomically where required.
6. Return a generic denial without exposing foreign object metadata.

## 6. Role/permission matrix (initial proposal)

| Capability | Owner | Admin | Manager | Finance | Operator | Support | Viewer |
|---|---:|---:|---:|---:|---:|---:|---:|
| View tenant dashboard | yes | yes | yes | yes | yes | scoped | yes |
| Manage memberships | yes | yes | no | no | no | no | no |
| Manage operational missions | yes | yes | yes | no | scoped | no | no |
| View financial reports | yes | yes | limited | yes | no | no | no |
| Change payout/payment settings | approval-gated | approval-gated | no | propose only | no | no | no |
| Export personal data | approval-gated | approval-gated | no | no | no | scoped | no |
| Close tenant | approval-gated | no | no | no | no | no | no |

This matrix is provisional. Final permissions must be mapped to actual BELYBUZ business workflows, legal obligations, and separation-of-duties requirements.

## 7. Required adversarial tests

Use two synthetic tenants A and B, users A-owner, A-operator, B-owner, suspended-A-user, revoked-A-user, and platform-support-without-tenant-membership.

- A-owner can read/write only authorized A resources.
- A-operator cannot manage members, payout settings, or tenant closure.
- B-owner cannot read/update/delete any A mission, client, intervenant, document, complaint, contract, expense, wallet, or payment object even when guessing valid IDs.
- Changing `tenant_id` in body, URL, query, localStorage, or headers cannot change server-resolved tenant context.
- Suspended/revoked membership is denied on the next request, including with a previously valid session.
- A mission whose client, intervenant, prestation, and tenant relationships disagree is rejected.
- Webhook replay, forged metadata, duplicate event, and mismatched connected account cannot cross tenant boundaries.
- List/search/count/export endpoints are tenant-scoped; pagination and aggregate endpoints cannot leak cross-tenant counts.
- Background jobs re-resolve ownership before acting and cannot be tricked by stale queued tenant IDs.
- Audit events are written for sensitive operations and cannot be modified by tenant users.

Each test must assert response status, absence of leaked data, no unauthorized state mutation, and expected audit behavior.

## 8. Safe rollout plan

1. Verify actual identity schema, FK conventions, all table relationships, and current migration state at the exact base SHA.
2. Produce an entity-relationship diagram and record-by-record ownership mapping plan using counts only; do not expose business data.
3. Build migration on an isolated branch; make it additive and forward-only.
4. Add server authorization middleware and route-level tests before enabling any new write path.
5. Backfill only with a reviewed deterministic mapping; ambiguous/unowned records go to quarantine, not a guessed tenant.
6. Run two-tenant adversarial tests and Preview E2E with synthetic accounts.
7. Restore a disposable Preview snapshot and verify rollback/recovery.
8. Keep feature flags off until the complete test suite passes.
9. Obtain founder approval before any remote migration or production activation.

## 9. Explicit current decision

Mission writes and all mission-related money movement remain fail-closed until tenant authorization, relationship integrity, and atomic ledger settlement are independently demonstrated. This proposal alone does not authorize implementation, migration, merge, or deployment.
