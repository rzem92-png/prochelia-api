# BELYBUZ — P0 route / authorization / schema-side-effect matrix

Audit date: 2026-12-04
Source: `src/index.js` on main SHA `d54e20f81407228e56b9580053f212905200089d`.
Scope: source-level dispatch and call-order review only. No live request, D1 mutation, secret read, or deployment.

## Findings matrix

| Dispatcher / routes | Pre-dispatch schema helper | Endpoint-level gate observed | Ordering finding |
|---|---|---|---|
| `handleConsolidated()`: `/api/consolidated/info`, `/api/ops/dashboard`, `/api/journal`, `/api/cases`, `/api/cases/approve`, `/api/metiers`, `/api/metiers/suggest`, `/api/pricing/quote`, `/api/finance/summary`, `/api/complaints`, `/api/settings/phase` | `ensureConsolidatedSchema()` | varies by endpoint; `consolidatedInfo()` inspected without auth | P0: DDL runs before route dispatch and before downstream authorization |
| `handleV139()`: `/api/ops/case/execute`, `/api/ops/outbox/process`, `/api/copilot/briefing`, `/api/clients/score`, `/api/loyalty/update`, `/api/quality`, `/api/capacity/dashboard`, `/api/finance/forecast`, `/api/system/audit` | `ensureOperationalSchema()` | some downstream handlers call `requireAuthRole()` | P0: DDL runs before downstream authorization |
| `operationalExecute()` direct action | none before function | `requireAuthRole(...['gerante'])` then schema helpers | better auth order, but runtime DDL remains |
| `copilotBriefing()` | none before function | `requireAuthRole(...['gerante'])` then schema helpers | better auth order, but runtime DDL remains |
| `copilotNextActions()` | none before function | `requireAuthRole(...['gerante'])` then schema helpers | better auth order, but runtime DDL remains |
| `productionConfigCheck()` called from GET audit | read-only mode skips schema helpers | audit route has manager gate | preserve read-only behavior |
| `runNationalBackup()` | calls `ensureNationalContinuitySchema()` | backup route wrapper checks GERANTE before call | authorized operation still performs DDL in request lifecycle |

## Source locations

- `handleConsolidated()`: lines 1806–1823.
- `operationalExecute()`: lines 2371–2390.
- `copilotBriefing()`: lines 2476–2489.
- `handleV139()`: lines 2504–2522.
- `productionConfigCheck()`: lines 2584–2612.
- `copilotNextActions()`: lines 2622–2635.
- `handle()` and scheduled backup: lines 3148–3190.
- national backup wrappers and schema bootstrap: lines 3207–3305.
- strict read-only production audit: lines 3622–3652.

Line numbers are anchored to the audited main SHA above; they may shift on later commits.

## Important scope distinction

The audit confirms request-side schema DDL before endpoint-level authorization in the two dispatchers above. It does not assert that every listed endpoint is publicly accessible or that schema DDL itself returns customer data. It establishes an avoidable mutation-before-authorization ordering defect and a broader architectural problem: application request handlers own schema lifecycle.

## Required safe refactor

1. Build a route metadata registry containing allowed methods, authentication requirement, role/permission, and handler.
2. Run method validation, origin validation, session authentication and authorization before any route handler can access D1.
3. Remove `ensure*Schema()` calls from dispatchers and ordinary handlers; provision schema only through reviewed canonical migrations.
4. For missing tables, return a stable readiness failure; never self-heal by DDL during ordinary requests.
5. Keep explicitly authorized administrative schema bootstrap separate, disabled by default, auditable, and impossible to invoke from customer-facing routes.
6. Ensure scheduled tasks also check prerequisites without silently creating production schema.
7. Do not treat global role as tenant authorization. Every business object read/write must resolve active tenant membership and permission after tenant model is implemented.

## Acceptance tests

- Every route has an explicit method/auth/permission policy.
- Unknown route and wrong method cause no D1 access.
- Missing/invalid session causes no D1 write and no DDL.
- Authenticated wrong role causes no D1 write and no DDL.
- Mutating wrong-origin request causes no D1 write and no DDL.
- Authorized request against a migrated disposable DB succeeds as expected.
- Authorized request against a DB missing a required migration fails read-only with a diagnostic.
- Cross-tenant IDs, revoked membership, suspended membership and role escalation are denied.
- Test fakes record every SQL statement and assert zero CREATE/INSERT/UPDATE/DELETE before the relevant policy passes.
- Test migrations on fresh D1-compatible SQLite and on a disposable restored Preview clone; compare schema and migration lineage.

## NEXUS SUPRA execution request

NEXUS must use this matrix and the existing P0 audit to prepare an isolated code PR. Do not add a new parallel issue or branch. Before coding, compare current PR HEAD and the target code SHA; identify conflicts with open PRs #833/#834 and any auth/Worker work. Split changes:
- PR A: dispatcher method/auth ordering + no-side-effect tests.
- PR B: migration-owned schema and read-only readiness after PR A is accepted.
- PR C: tenant membership and tenant-scoped permissions after canonical identity mapping.

Attach exact commit SHA, changed-file list, test commands, logs, negative-test write counters, and Preview URL. A CI pass is not E2E proof.

## Release boundaries

Preview and disposable environments only. No merge, Production deployment, remote migration, secret/permission changes, customer data access, Stripe Live charge/transfer/refund/payout, or real-payment activation. Stripe remains Sandbox-only until payment, commission, webhook, idempotency, ledger and reconciliation E2E are independently proven. Human release approval remains mandatory.
