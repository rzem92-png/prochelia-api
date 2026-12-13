# BELYBUZ — Backend reuse and integration audit

Status: read-only source audit; no runtime behavior or schema changes.

Audit basis: default branch source snapshot inspected on 2026-12-13. This note distinguishes observed source from conclusions that still require runtime evidence.

## 1. Authentication actually used by the main Worker

Observed in `src/index.js`:
- The module imports `handleV7Route` from `./v7-routes.js`.
- The main session resolver `getSessionUser(request, env)` reads the `prochelia_session` cookie, hashes the token, joins `sessions` to `users`, checks expiry and active user status, and returns `{ user, session_id, token_hash }`.
- `safeUser` exposes the global user role and profile fields.
- The main `requireAuthRole(request, env, roles)` checks the session and compares `auth.user.role` to a global role list.
- The returned session context shown in this resolver has no `tenant` or workspace membership property.

This proves session authentication and global role checks exist. It does not prove a tenant-bound principal is established by the main Worker.

## 2. Accounting module reuse boundary

Observed in `src/accounting-api.js`:
- `handleAccountingRoute(request, env, auth)` expects both `auth.user.id` and `auth.tenant.id`; otherwise it returns `TENANT_CONTEXT_REQUIRED`.
- Its entity, account, journal and journal-line queries consistently filter by `tenant_id`; entity reads also scope by entity ID.
- Journal creation uses integer cents, validates payloads, uses an idempotency key and creates DRAFT journals.
- Posting requires an allowed role and segregation of duties; reversal creates a separate DRAFT reversal rather than editing the posted journal.
- The module's own tests construct a synthetic auth object containing `tenant: { id, role }`.

Critical integration finding:
- The inspected `src/index.js` imports `handleV7Route`, but does not import `accounting-api.js` or call `handleAccountingRoute`.
- Therefore the existence of the accounting module does not prove it is reachable through the deployed main Worker dispatcher.
- The main session resolver inspected above does not attach `auth.tenant`.
- The canonical migration directory inspected contains the wallet ledger and a simpler `accounting_ledger`, but the reviewed migration set did not establish that the four `accounting_entities / accounting_accounts / accounting_journals / accounting_journal_lines` tables required by `accounting-api.js` are part of the active canonical migration chain.

Conclusion: the accounting module is a potentially reusable isolated implementation, not a verified production/Preview capability. Do not route BELYBUZ commerce through it until dispatcher wiring, tenant derivation, schema lineage and exact migration readiness are proven.

## 3. Existing ledger structures are not interchangeable

The canonical migration set includes:
- `0004_atomic_wallet_ledger.sql`: per-user wallets and append-only `payment_wallet_ledger`, with idempotency key, currency, integer deltas and triggers to apply balance changes atomically and reject update/delete.
- `0009_finance_workspace_schema.sql`: user-scoped finance entries, exports and resolution cases.
- `0018_consolidated_business_schema.sql`: legacy `accounting_ledger` rows with reference, account code, direction, amount and currency, alongside operational business tables.

These structures serve different purposes:
- A user wallet balance is not a double-entry general ledger.
- A generic legacy accounting event table is not automatically a balanced journal.
- A finance workspace entry is not a creator payable or payout eligibility decision.
- None of these by itself supplies creator/event ownership, offer version, order lifecycle, provider settlement evidence, refund/dispute state, rights, or multi-tenant workspace membership.

Do not reuse a table by name alone. Map semantics, constraints, transaction boundaries, access policy and reconciliation requirements first.

## 4. Verified blockers

1. No verified tenant derivation from authenticated user in the main session resolver.
2. No verified dispatcher path from the main Worker to `handleAccountingRoute`.
3. No evidence yet that the required double-entry accounting schema is in the active canonical migration sequence.
4. No verified workspace membership model for multiple creators and collaborators.
5. No event/offer/order/PSP integration established by this audit.

## 5. Safe next slice

- Trace the full main Worker dispatch function and every call site that creates auth context.
- Inspect all migration directories and workflow migration manifests, not just filenames returned by code search.
- Trace the accounting module's intended deployment entry point and schema readiness function.
- Add a test proving a real Worker request cannot forge tenant context through headers/body/query parameters.
- Only after a canonical tenant resolver exists, add read-only creator workspace discovery with negative cross-tenant tests.
- Only after schema and dispatcher are qualified, decide whether to adapt the accounting journal module or implement a dedicated commerce ledger adapter.

## 6. Explicit non-actions

This audit adds no routes, SQL, migrations, auth changes, payments, provider integrations, balances, payouts or autonomous capabilities. No remote D1/R2 operation, secret change, deployment or production release is authorized.
