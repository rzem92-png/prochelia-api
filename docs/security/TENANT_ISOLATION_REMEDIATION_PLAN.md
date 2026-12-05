# BELYBUZ — Tenant isolation: design and remediation gates

Date: 2026-12-05  
Status: Draft architecture decision; no schema or data changes authorized.

## 1. Why this is a P0

The current API audit found directory and finance reads that are not scoped to an organization:
- `directoryList()` authorizes a `gerante` session, but its client/intervenant queries do not constrain results through an organization owner or active membership.
- `financeRowsForUser()` uses an effectively global predicate for `GERANTE`, `ADMIN` and `FINANCE` on financial records.
- `business_profiles.owner_user_id` and some `company_id` columns exist, but there is no demonstrated, consistent membership model covering all business and financial records.

This is evidence of missing tenant-scoped authorization in the audited code paths. It is not, by itself, evidence that a specific cross-tenant disclosure has been exploited. Until fixed and tested, tenant isolation is **NOT VERIFIED** and Production remains NO-GO.

## 2. Security invariants

1. A tenant is an organization/business account, not a role string and not a client-supplied ID.
2. The server resolves the active organization from the authenticated session and a current, active membership. A request parameter, URL, header, form field, or JWT claim alone cannot grant tenant scope.
3. Every tenant-owned read, write, export, search, count, aggregate, attachment, and background job is scoped to the resolved organization before data is returned or mutated.
4. Platform operations are distinct from tenant administration. A platform administrator does not silently inherit routine access to all tenant content; exceptional access is explicit, time-bound, reason-coded, logged, and reviewable.
5. Mission access is participant-aware: the client, assigned provider, and authorized organization operators see only the mission data required for their role. One party's membership must not grant access to another unrelated tenant.
6. Financial records inherit an immutable organization/mission scope. A finance role is scoped to its organization and permitted ledger accounts; it is not a global bypass.
7. Missing, ambiguous, inactive, or inconsistent ownership fails closed. Never fall back to an unfiltered query.
8. Tenant isolation must be proven with negative cross-tenant tests, not inferred from schema names or a successful happy path.

## 3. Proposed identity and relationship model

Use explicit organizations and memberships as the authorization root:

- `organizations`: stable organization ID, legal/display identity, country, lifecycle status, timestamps.
- `organization_memberships`: organization ID, user ID, organization-scoped role, status, invited/activated/revoked timestamps; unique active membership constraints and indexes on (user_id, status) and (organization_id, status).
- `business_profiles`: retain only as a profile/organization metadata layer if its current semantics are confirmed; do not assume every profile is an organization or silently map it to one.
- Organization-owned business records: add a non-null `organization_id` only after ownership semantics and historical mapping are approved. Keep foreign keys and indexes.
- Marketplace identity records: decide explicitly whether a client/intervenant profile is global to a person, organization-owned, or has both a global identity and organization-specific relationship. If profiles can participate in multiple organizations, model that with explicit link tables rather than one guessed tenant column.
- `missions`: persist the contracting organization (when applicable) and keep client/provider participant references. Enforce access through the mission's organization and/or explicit participant relationship; do not infer access from a user's broad role.
- `paiements`, `payment_wallet_ledger`, `wallets`, `finance_workspace_entries`, `finance_export_log`, refunds/disputes and payout records: carry or derive a validated immutable organization/mission/account scope. Never authorize from a client-supplied `company_id` alone.
- Complaints, support cases, documents, notifications, attachments, audit events, exports, background jobs and search indexes: define and propagate the same scope; prevent indirect cross-tenant leaks through counts, metadata, filenames, URLs, logs or caches.

The exact table mapping must be produced from the complete migration chain and all query/write paths before implementation. This document deliberately does not prescribe a blind bulk migration.

## 4. Authorization contract

Introduce one shared server-side resolver, conceptually:

`resolveTenantContext(request, sessionUser, resource?) -> { organizationId, membershipId, role, permissions }`

It must:
- verify the current session and active user status;
- resolve an explicit active organization membership server-side;
- enforce organization-scoped role and permission;
- validate resource ownership/organization membership in the same query or transaction;
- reject stale, revoked, ambiguous, missing or cross-organization context;
- record privileged access and denial events without logging secrets or unnecessary personal data.

Use centralized policy helpers for directory, missions, support, documents, finance, exports and background workers. Avoid scattered role-only checks and avoid `WHERE 1=1` authorization shortcuts.

## 5. Historical data migration — no guessed ownership

Before writing any migration:
1. Inventory all tables, columns, foreign keys, views, triggers, indexes, queries, API routes, scheduled jobs and exports.
2. Produce a record-level ownership mapping report for Preview only, with counts of mapped, ambiguous, orphaned and conflicting rows.
3. Identify the authoritative source for each mapping (existing owner user, verified business profile, contract/mission relationship, ledger/account reference).
4. Do not assign records to the first admin, infer from email domains, timestamps, names, or current role, or use a blanket default organization.
5. Quarantine ambiguous/orphaned records from tenant-facing reads until manually reconciled under an audited process.
6. Design additive, restartable migrations with backup/restore proof and rollback/recovery plan. Preserve identifiers and financial history.
7. Reconcile Preview and Production schema divergence before any migration planning for Production. Production currently lacks a migration registry and materially diverges from Preview; do not copy Preview schema into Production.

## 6. Required test matrix

Create at least two organizations (A and B), users with owner/manager/finance/client/provider roles, plus a separately modeled platform operator.

For every endpoint and data path, assert:
- A manager sees only A's directory, missions, support cases, documents and financial records.
- B manager sees only B's records.
- A user cannot read, update, delete, export, search, count, attach, or infer B records by changing IDs, query parameters, pagination offsets, filters, sort keys, filenames or resource URLs.
- A finance user can see only authorized A ledger/account entries; no role-string bypass.
- Mission participants see only their own mission and permitted fields; unassigned providers and unrelated organizations are denied.
- Revoked membership and disabled user/session immediately lose access.
- Missing organization context, unknown organization IDs, malformed IDs and inconsistent ownership fail closed.
- Caches, background jobs, notifications, WebSockets, analytics, admin dashboards and exports preserve tenant scope.
- Platform break-glass access requires explicit permission, reason, expiry and immutable audit trail.

Tests must include both positive and negative assertions and run against an isolated D1 fixture with representative historical data.

## 7. Rollout gates

- Gate A — inventory: complete table/API/query/worker matrix and ownership report.
- Gate B — policy: approve role matrix, organization semantics, marketplace identity model and break-glass policy.
- Gate C — migration: additive migration tested on disposable Preview clone; no ambiguous records silently assigned.
- Gate D — enforcement: shared tenant resolver applied to all routes, exports, workers and finance operations.
- Gate E — verification: automated cross-tenant denial tests, security review, audit log review and restore test.
- Gate F — release: staged Preview acceptance and explicit owner approval. Production remains blocked until schema drift and all other P0 gates are resolved.

## 8. Explicitly out of scope for this design commit

No D1 schema/data changes, no API behavior changes, no secrets or permissions changes, no Cloudflare deployment, no Stripe calls, no financial execution, no merge, and no Production action.

## 9. Related work

- API central audit issue: #830.
- NEXUS SUPRA read-only runtime: PR #846. Its heartbeat reports `TENANT_ISOLATION: NOT_VERIFIED` until these gates pass.
- Governance and human approval model: PR #835.


## 10. Exact source-code findings confirmed on the audited API main

The following observations were rechecked against `src/index.js` on the audited main snapshot (the file blob returned by GitHub was `d54e20f81407228e56b9580053f212905200089d`; the code-search result references main commit `f61cec35604c26e06d8f036ec275cb246a1d494c`). They are source-level findings, not a live exploitation test.

### Directory

`directoryList(request, env, kind)`:
- requires an authenticated session and the role string `gerante`;
- the clients query joins `clients` to `users`, but has no organization or membership predicate;
- the intervenants query joins `intervenants` to `users`, but has no organization or membership predicate;
- pagination is bounded (100 rows) but pagination does not create tenant isolation;
- `GET /api/clients` and `GET /api/intervenants` route to this function.

Required remediation: resolve an active organization membership server-side and constrain both queries by the verified organization/profile relationship. Do not accept an organization identifier as sufficient authorization.

### Finance

`financeRowsForUser(env, user)` currently:
- sets payment transaction predicate to `1=1` for `GERANTE`, `ADMIN` and `FINANCE`;
- selects all `finance_workspace_entries` for those roles without an organization predicate;
- selects all `payout_requests` for those roles without an organization predicate;
- only scopes other users by a user identifier (`intervenant_id`, `client_id`, or `user_id`), which is not a substitute for validating mission/organization ownership and participant access.

`financeAuth()` permits a broad set of role labels, including `SUPPORT`, while the downstream row resolver uses a separate role-specific branching policy. The role matrix must be unified and documented; role names must never act as a tenant boundary.

Required remediation: scope payment transactions, ledger entries, payout requests, summaries, exports and every downstream aggregate to the server-resolved organization/account and the user's explicit permission. Separate platform-level support access from ordinary tenant finance access.

### Existing schema evidence is insufficient

The current canonical consolidated migration defines `business_profiles(id, kind, display_name, owner_user_id, status, ...)`. Other operational tables include some `company_id` columns, but the audited directory and finance reads above do not use a consistent membership/organization join. This is not sufficient to retrofit a safe tenant filter without first defining what each profile/company represents and mapping historical records.

### Immediate containment and acceptance

- Keep these paths production-blocked until tenant-aware authorization is implemented.
- Add regression tests that seed two organizations with overlapping roles and assert that manager A, finance A, and support A cannot read any records belonging to B through directory, payments, ledger, payouts, summaries, exports, pagination, IDs, or filters.
- Test platform administrator access separately as an explicit audited capability, not a side effect of the `ADMIN` label.
- Treat query errors and unresolved ownership as fail-closed; do not silently return a global fallback or an empty-but-successful response that masks a policy failure.


### Additional finance-path finding: schema DDL during authenticated reads

The audited `financeAuth()` calls `ensureFinanceWorkspaceSchema(env)` before returning an authorized session. That helper executes a list of `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` statements using `.run()`. As a result, a request entering a finance read path can perform DDL as a side effect of authorization/read handling.

Required remediation:
- remove schema creation from request-time read/authentication paths;
- move schema changes to reviewed, versioned, additive canonical migrations with explicit Preview-only rollout controls;
- make finance reads fail closed with a clear schema-not-ready response if required tables are absent;
- add a regression test asserting that finance GET/auth flows issue no DDL or data writes.


## 11. Additional Finance mutation and authorization findings (source audit)

The same audited `src/index.js` snapshot shows that tenant isolation must cover mutations and case resolution, not only dashboard reads:

- `financeRoleAllowed()` accepts CLIENT, CLIENT_SOCIAL, SOCIETE, COMPANY, INTERVENANT, GERANTE, ADMIN, FINANCE and SUPPORT. This is a coarse route-entry allowlist, not a permission matrix.
- `financeEntryCreate()` uses `financeAuth()` and inserts a manual `finance_workspace_entries` row for the authenticated user. It does not resolve an organization/account context or validate a referenced mission/financial object against the caller's tenant. The user ID stored on the row is not sufficient authorization for downstream finance readers.
- `financeProblemResolve()` fetches a resolution case by its ID alone, then allows a caller if they own the row OR have one of the global role labels GERANTE, ADMIN or FINANCE. There is no organization/membership predicate on the case lookup or manager override. This can permit a manager in one organization to resolve another organization's case if the identifier is known; this is a code-path risk requiring a negative test, not a claim of observed exploitation.
- `financeProblemCreate()` stores user/role and an optional caller-provided reference ID, but no server-verified organization/mission scope. Resolution and audit must not treat that reference ID as trusted ownership.
- `financeExport()` creates an export-log row after generating data. The export's authorization and data scope must be derived from the same verified tenant/account context, and the log must retain that immutable scope.

Required remediation:
1. Define a per-action finance permission matrix (dashboard, export, manual ledger entry, create case, resolve case, payout visibility, refund/dispute actions) for client, provider, organization manager, finance operator, support and platform break-glass.
2. Resolve organization membership and resource ownership server-side for every finance route, including both reads and writes. Never let a role label alone authorize cross-tenant access.
3. For case resolution, query the case with its verified tenant scope and perform the authorization check and update atomically; deny unknown, ambiguous or mismatched ownership.
4. Bind ledger entries and support/finance cases to validated organization/account/mission references; do not accept arbitrary client-supplied reference IDs as proof.
5. Add two-tenant negative tests for guessed case IDs, manual ledger entries, exports, payout IDs and all manager/finance/support overrides.
6. Keep financial execution (charges, refunds, transfers and payouts) disabled until the PSP adapter, idempotency, reconciliation, approval and audit gates are separately proven.

These findings are based on static source inspection. They require isolated tests and a reviewed remediation; no live account or financial operation was attempted.


## 10. Verified schema evidence and migration-lineage constraints

This section records concrete evidence from the current `main` snapshot `f61cec35604c26e06d8f036ec275cb246a1d494c` and the canonical Preview migration files. It is not a migration authorization.

### Identity and business ownership evidence

- `0000_auth_foundation.sql`: `users` and `sessions` provide global authentication identities; there is no organization membership table.
- `0001_core_business_schema.sql`: `clients.user_id` is UNIQUE and references `users(id)`; `intervenants.user_id` is also UNIQUE and references `users(id)`. This represents one client profile and one provider profile per user, not membership of one person in multiple business organizations.
- `missions` references `clients(id)` and `intervenants(id)`; the base definition has no `organization_id` or `company_id`.
- Canonical `0018_consolidated_business_schema.sql` defines `business_profiles(id, kind, display_name, owner_user_id, status, ...)`, but `owner_user_id` is nullable, has no declared foreign key, and the migration does not define an organization-membership relationship. A search of the current Worker source finds the table definition but no authoritative create/use flow that proves its semantics. It must not be assumed to be a complete organization model.
- The payment processor schema defines `payment_accounts.user_id`, `wallets.user_id`, `payout_requests.user_id`, and `payment_wallet_ledger.user_id`; `payment_transactions` carries optional `mission_id`, `client_id`, and `intervenant_id`, but no organization scope. Financial ownership cannot be inferred safely from a role or from a profile display name.
- Canonical `0009_finance_workspace_schema.sql` defines Finance entries and resolution cases with `user_id` only. It has no organization or ledger-account scope.
- Several later tables have nullable `company_id` fields (including `operational_cases`, `commercial_tasks`, `complaints`, `support_cases`, loyalty and strategic records), but the inspected definitions do not provide a uniform FK to `business_profiles`, nor a consistent mandatory scope. Their presence does not establish tenant isolation.
- `accounting_ledger`, `copilot_briefings`, `activity_journal`, `compliance_events`, notification outboxes and other platform-level records have separate semantics; they need explicit classification as platform-global, tenant-owned, or derived/partitioned before adding scope columns.

### Consequence for the target model

Do not add `organization_id` to `clients` or `intervenants` as a blind one-to-one mapping: their current uniqueness constraints make the profile model person-centric, while BELYBUZ must support people and providers participating in multiple organizations. Prefer an explicit relationship model, provisionally:

- `organizations(id, legal_name, display_name, country_code, status, created_at, updated_at)`;
- `organization_memberships(id, organization_id, user_id, role, status, created_at, activated_at, revoked_at)`, with uniqueness and lookup indexes designed for active memberships;
- `organization_client_profiles(organization_id, client_id, status, ...)` and/or `organization_provider_profiles(organization_id, intervenant_id, status, ...)` only if product rules confirm profiles can be shared across organizations; otherwise use explicit organization-owned profile records and preserve a separate global identity;
- a mission contract scope and participant relationships, with a clear distinction between B2C direct customer contracts and B2B company contracts;
- immutable organization/account scope on financial transactions and ledger movements, derived and validated from the server-side mission/contract/payment account—not accepted from request JSON.

This is a candidate model, not an approved final schema. It requires product/legal decision on who contracts with whom in B2C and B2B, whether client/provider profiles are portable across organizations, and whether a company can manage external providers without owning their personal identity.

### Migration lineage warning

- The Preview migration workflow uses the canonical directory `migrations-preview-canonical/`, whose current chain is numbered 0000–0022.
- The legacy `migrations/` directory is not interchangeable with that chain. It contains two different files with the same `0005` prefix (`0005_payment_processor_schema.sql` and `0005_payment_runtime_schema.sql`), while canonical `0005` is the security rate-limit migration.
- Never combine or lexically apply both directories. Any future tenant migration must be added to the explicitly selected canonical chain, use a unique next sequence number, and pass the existing migration validation workflow against a disposable isolated D1 copy.
- Production currently has no `d1_migrations` registry and materially diverges from Preview; no migration is authorized or safe for Production at this stage.

### Required next design decisions

1. Confirm B2C contract owner (platform vs service provider) and B2B contracting company semantics.
2. Confirm whether client/provider profiles are global identities with organization links or organization-owned profiles.
3. Define organization-scoped role and permission matrix, including platform operator break-glass.
4. Inventory every route and background job that reads or writes each table and classify the scope.
5. Produce Preview-only ownership counts (mapped / ambiguous / orphaned / conflicting) using only authoritative relationships; no automatic assignment of ambiguous historical rows.
