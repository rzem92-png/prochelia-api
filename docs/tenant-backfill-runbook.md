# BELYBUZ — Tenant backfill runbook

## Status

Design only. This document does not authorize a Preview or Production migration, data update, or tenant activation. The consolidated canonical migration `0024_nullable_tenant_scope_columns.sql` adds nullable `tenant_id` columns to 57 business/transverse tables and a review register. Migration `0025_payment_tenant_scope.sql` adds tenant scope to five payment tables. Both are additive; existing rows remain unassigned. Existing rows must remain unassigned until evidence is reviewed.

## Non-negotiable rules

1. Never infer an organization from a platform role, email domain, company name, geographic location, or the fact that a user created a record.
2. Never assign a row when its owner has zero or more than one eligible active organization membership.
3. Never choose one side of a conflicting relationship. Quarantine the row and its dependent records.
4. A NULL `tenant_id` is unassigned and must not be interpreted as global data.
5. Every approval must identify the source row, candidate organization, reviewer, timestamp, and an opaque evidence reference. Do not put personal data or document contents in `evidence_ref`.
6. The review and update process must run on an isolated, restorable D1 copy first. No remote apply until a separate reviewed change and explicit approval.

## Read-only Preview inventory (2026-12-13)

The exact D1 Preview database `prochelia-preview-eu-2026-11-17` was queried read-only. No personal rows or secrets were selected. At the time of this audit:
- `organizations`, `organization_memberships`, and `organization_resource_links`: 0 rows each.
- `users`, `sessions`, `wallets`, and `payment_wallet_ledger`: 0 rows each.
- All 57 tables targeted by migration 0024: 0 rows each.
- `backup_runs`, `backup_objects`, and `backup_verifications`: 0 rows in D1's internal backup registry.

Therefore there are currently no Preview business records to backfill into organizations. This does not prove that Production has no records, and it does not authorize applying migration 0024 to Preview or Production. Repeat the inventory against the exact isolated snapshot immediately before any future backfill.

The legacy `organization_resource_links` table is an explicit ownership-evidence source when it contains rows. The Preview audit found 0 links and 0 orphaned references across its four resource types, so it currently provides no row-level mapping evidence.
 
## Evidence-based mapping rules

### Direct ownership

- `clients`: a candidate organization may be proposed only when the client's `user_id` has exactly one active membership. If the user belongs to multiple organizations, require explicit evidence and review.
- `intervenants`: same rule using `intervenants.user_id`.
- `commercial_prospects`, `recruitment_candidates`, `sales_results`, `copilot_growth_actions`, and other user/manager-created rows: do not infer scope from `created_by`, `owner_user_id`, or a role alone. Require a verified parent entity or explicit evidence.

### Mission and dependent records

- `missions`: client and intervenant must both resolve to the same organization. If either is missing, ambiguous, or conflicting, leave the mission unassigned.
- `disponibilites`: derive only from an already verified intervenant tenant.
- `paiements`, `evaluations`, `conflits`, `mission_security`, and mission-linked security/audit rows: derive only from a mission that has been approved and assigned; verify every referenced actor is entitled to that organization.
- `documents`: user ownership alone is insufficient when a user can belong to multiple organizations. Require a verified business parent or explicit evidence.
- `document_security_scans`: follow the approved tenant of the referenced document; never infer independently.

### Finance and operational records

- `accounting_ledger`, `finance_workspace_entries`, `finance_resolution_cases`, `commercial_events`, `loyalty_events`, `loyalty_balances`, `quality_events`, `complaints`, `support_cases`, `operational_cases`, and outbox rows: derive scope only when all relevant non-null parent references agree on exactly one approved tenant. Conflicts and orphan rows stay unassigned.
- The consolidated migration 0024 adds nullable tenant scope to `wallets` and `payment_wallet_ledger`; migration 0025 adds `payment_transactions`, `payout_requests`, `payment_disputes`, `payment_reconciliation` and `payment_audit`. These additions do not assign existing rows. Wallets currently have a user-level uniqueness constraint; a tenant identifier alone does not change that invariant. Keep financial routes closed until ownership semantics, reconciliation and cross-tenant finance tests are explicitly approved.
- Platform-wide catalogs, market signals, shared security controls, system configuration, and global audit infrastructure remain platform-scoped unless a separate explicit product decision makes them tenant-owned.

## Review and application sequence

1. Take a verified, encrypted backup of the exact Preview D1 database and test its restoration into a separate isolated database.
2. Inventory row counts and foreign-key relationships without exporting personal data. Produce per-table counts of total, already assigned, unassigned, ambiguous, orphaned, and conflicting rows.
3. Generate candidate mappings only from deterministic relationship rules above. Store one review record per source row in `tenant_backfill_reviews`.
4. A reviewer with verified authority for the candidate organization reviews the evidence. Platform-wide operator access alone is not proof of tenant ownership.
5. Apply only `APPROVED` mappings, in small batches, with a precondition that the target row still has `tenant_id IS NULL`. Abort a batch if a source row changed or if related records disagree.
6. Re-run foreign-key checks and cross-tenant relationship checks. Compare row counts and financial aggregates before and after. No row may silently disappear or be reassigned.
7. Keep unresolved rows NULL and inaccessible through tenant-scoped routes. Record the report, code SHA, migration SHA, database snapshot identifier, reviewer and execution timestamp.
8. Repeat the same process on a disposable restore before any Preview deployment. Production remains NO-GO until separate human approval.

## Required verification queries (illustrative only)

Run against an isolated copy, adapt table names only after checking the exact schema:

```sql
PRAGMA foreign_key_check;

SELECT COUNT(*) AS unassigned_clients
FROM clients
WHERE tenant_id IS NULL;

SELECT COUNT(*) AS unassigned_missions
FROM missions
WHERE tenant_id IS NULL;

SELECT COUNT(*) AS mission_client_tenant_mismatches
FROM missions m
JOIN clients c ON c.id = m.client_id
WHERE m.tenant_id IS NOT NULL
  AND (c.tenant_id IS NULL OR c.tenant_id <> m.tenant_id);

SELECT COUNT(*) AS mission_intervenant_tenant_mismatches
FROM missions m
JOIN intervenants i ON i.id = m.intervenant_id
WHERE m.tenant_id IS NOT NULL
  AND (i.tenant_id IS NULL OR i.tenant_id <> m.tenant_id);
```

These queries are examples of acceptance checks, not permission to run writes. The final backfill must include equivalent checks for every relationship-bearing table and every financial invariant.

## Release gate

Tenant business routes may be reopened only after:
- every relevant query includes `tenant_id = verified_tenant_id`;
- the authenticated user has an active membership for that tenant and the route enforces its role;
- parent-child tenant equality is checked on reads and writes;
- cross-tenant IDOR tests cover both read and mutation paths;
- ambiguous/unassigned rows remain inaccessible;
- backup/restore and finance reconciliation evidence is accepted.


## Transaction and PSP route audit (2026-12-13)

Read-only source review of the candidate `src/index.js` at commit `71ada66b8c9828114fe53f99ff6fd5bbb51b9ce8` found:

- Payment handler functions exist in the source (`paymentOnboard`, `paymentStatus`, `createMissionPayment`, `finalizeMissionPayment`, `payoutRequest`, `paymentWebhook`, `openPaymentDispute`, `paymentAdminResolve`), but the main request dispatcher does not dispatch the advertised `/api/payments/*` paths to these handlers. Listing a path in `/api/info` is not proof that the route is implemented.
- `paymentsConfigured(env)` intentionally returns `false`; this remains the correct fail-closed behavior until a reviewed PSP adapter and full acceptance suite exist.
- The payment handler SQL currently uses user-level identifiers and does not consistently scope payment accounts, wallets, transactions, disputes, webhook settlement and payouts by `tenant_id`. These handlers must not be exposed by merely adding route cases.
- `paymentWebhook` rejects financial state-transition event types with `ATOMIC_SETTLEMENT_LEDGER_REQUIRED` (503), because an atomic settlement ledger is not implemented. Do not remove this guard until the ledger and replay/concurrency tests are complete.
- `finalizeMissionPayment` and `paymentAdminResolve` deliberately reject manual financial finalization/resolution pending verified PSP settlement/refund integration.
- The currently enabled tenant finance dashboard is a read-only tenant-filtered view; it is not evidence that charges, refunds, payouts or disputes work.

### Required implementation order before exposing payment routes

1. Define the tenant ownership model and uniqueness/idempotency constraints for every financial object.
2. Implement a PSP adapter contract for onboarding, payment intent/charge, transfer, payout, refund, dispute, webhook signature and provider reconciliation; keep all provider operations in test mode.
3. Make every lookup and mutation tenant-scoped and verify parent mission/client/intervenant tenant equality.
4. Implement an atomic, replay-safe settlement ledger and transactional wallet/payout reservation invariants.
5. Add route-level authorization tests plus provider sandbox E2E for success, failure, duplicate event, replay, timeout, refund, transfer reversal, payout failure and reconciliation.
6. Only then dispatch payment routes behind explicit feature gates. No production activation is implied by these steps.
