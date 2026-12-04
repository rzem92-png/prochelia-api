# BELYBUZ — P0 follow-up: schema DDL occurs before route authorization

Audit date: 2026-12-04
Repository: rzem92-png/prochelia-api
Inspected source: `src/index.js`, main SHA `d54e20f81407228e56b9580053f212905200089d`.
Status: read-only code audit. No source, D1, secrets, or deployment changed.

## Correction to the previous audit note

The previous note correctly identified runtime DDL helpers but did not yet enumerate their call sites. The current source inspection confirms that these helpers ARE invoked by request handlers, not merely defined.

## Confirmed call paths

### A. Consolidated endpoints — schema helper before endpoint authorization

In `handleConsolidated()`:
- Lines 1808–1810: for `/api/consolidated/info`, `/api/ops/dashboard`, `/api/journal`, `/api/cases`, `/api/cases/approve`, `/api/metiers`, `/api/metiers/suggest`, `/api/pricing/quote`, `/api/finance/summary`, `/api/complaints`, and `/api/settings/phase`, the handler calls `ensureConsolidatedSchema(env)` before dispatching to the endpoint function.
- The endpoint-specific authorization checks occur later in those functions, where present.
- `/api/consolidated/info` is dispatched to `consolidatedInfo()` and has no authentication check in the inspected function; it still triggers the schema helper first.

### B. Operational endpoints — schema helper before endpoint authorization

In `handleV139()`:
- Lines 2506–2512: `ensureOperationalSchema(env)` is called for `/api/ops/case/execute`, `/api/ops/outbox/process`, `/api/copilot/briefing`, `/api/clients/score`, `/api/loyalty/update`, `/api/quality`, `/api/capacity/dashboard`, `/api/finance/forecast`, and `/api/system/audit`.
- Dispatch follows at lines 2513–2521.
- Some endpoint functions do authenticate afterward (for example `operationalExecute()` at line 2372); the schema helper has already run before that check.

### C. Other explicit runtime schema calls

The inspected source also shows request-time calls to schema helpers after route-level authorization in some handlers, for example:
- `operationalExecute()`: authorization at line 2372, then schema helper at line 2374.
- `copilotBriefing()`: authorization at line 2477, then schema helpers at line 2478.
- `copilotNextActions()`: authorization at line 2623, then schema helpers at line 2624.
These are better ordered with respect to authentication, but still leave schema DDL in the request lifecycle and should be migrated to versioned migrations.

### D. Runtime DDL is broader than one helper

The source contains multiple helpers that execute `CREATE TABLE`, `CREATE INDEX`, or insert schema defaults at runtime, including:
- `ensureConsolidatedSchema()`
- `ensureOperationalSchema()`
- `ensureStrategicSchema()`
- `ensurePaymentSchema()`
- `ensureFinalHardeningSchema()`
- `ensureCommercialRecruitmentSchema()`
- `ensureFinanceWorkspaceSchema()`
- `ensureNationalContinuitySchema()`
- `ensureProcheliaMasterComplementSchema()`
- `productionSafetySchema()`

This is a schema-governance and availability risk. It must be inventoried comprehensively; do not assume migration 0018 alone covers every runtime-created object.

## Risk interpretation

A request reaching a handler may cause D1 schema writes before its endpoint-level authorization decision. This can create avoidable database side effects for unauthorized requests and makes request handling responsible for schema lifecycle. It also creates potential schema drift between deployed environments.

This audit does not claim that the DDL helper exposes business records or permits arbitrary SQL. The confirmed issue is the ordering and location of schema mutations, plus the existence of multiple runtime schema authorities.

## Required P0 correction

1. Build a complete route → dispatcher → auth gate → schema helper → data access matrix for all routes and wrappers, including the final production safety wrapper.
2. Ensure authorization and method validation occur before any route-specific database write, schema creation, queue insertion, or audit side effect.
3. Remove runtime DDL from normal request handlers. Version every required schema object in the canonical migration tree after reconciling duplicate/legacy history.
4. Replace schema-creating readiness and diagnostics with strictly read-only `sqlite_master` / `PRAGMA` checks.
5. Keep schema bootstrap as an explicit, tightly gated administrative operation only if unavoidable; it must not be callable by ordinary end users and must have explicit approval and audit.
6. Add tests proving that unauthenticated, forbidden-role, wrong-origin and unsupported-method requests do not execute DDL or mutate D1.
7. Test a fresh disposable D1, an existing Preview clone, and a restored clone; compare exact schema hashes and migration lineage.
8. Preserve all mission write and payment fail-closed guards.

## Regression test matrix

For every route in the consolidated and operational path lists:
- no cookie → 401/403 as designed, zero DDL and zero writes;
- authenticated wrong role → 403, zero DDL and zero writes;
- valid role → expected behavior only after schema is already provisioned by migrations;
- unsupported method → 405 before any D1 mutation;
- wrong Origin on mutating request → 403 before D1 mutation;
- absent required table → read-only readiness reports missing schema; it does not self-create it.

Add instrumentation/fakes in unit tests to assert no `CREATE TABLE`, `CREATE INDEX`, `INSERT`, `UPDATE`, or `DELETE` call is issued before the expected authorization gate.

## NEXUS SUPRA work order

- Treat this as a P0 code correction, not another feature request.
- Compare all relevant PR HEADs with this main SHA; do not patch main directly.
- First inventory all helper definitions and call sites in the exact target branch.
- Produce the route/auth/schema matrix and test harness before changing code.
- Implement a small Preview-only PR: auth/method gates before any request-side effects, and read-only diagnostics.
- Then migrate runtime-created objects to the canonical migration chain in a separate reviewed PR after duplicate migration lineage is resolved.
- Run exact-SHA CI and synthetic unauthorized request tests; attach logs and proof of zero writes.
- Report the exact commit, changed files, test commands, results, remaining risks and Preview deployment URL.

## Release boundaries

No merge, production deploy, remote migration, secret/permission changes, customer data access, Stripe Live charge/transfer/refund/payout, or activation of real payments is authorized. Stripe remains Sandbox-only until payment, commission, webhook, idempotency, ledger and reconciliation E2E are independently proven. Founder approval is required for sensitive release actions.
