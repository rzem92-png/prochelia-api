# BELYBUZ / PROCHÉLIA product continuity

**Status:** accepted product direction; implementation remains staged and production remains NO-GO.

## Decision

BELYBUZ is the new identity and continued evolution of PROCHÉLIA. It is not a separate product to be built alongside PROCHÉLIA. Existing PROCHÉLIA code, data, infrastructure, operational knowledge, audits and validated controls are retained as the product lineage unless a specific component is deliberately replaced through a reviewed migration.

## Non-negotiable migration rules

1. Do not create a parallel BELYBUZ stack or duplicate D1, Workers, R2 buckets, payment accounts, secrets or customer data merely to satisfy the new name.
2. Do not rename production resources, change bindings, move data, alter DNS, rotate secrets or migrate schemas as a cosmetic rename. First produce an inventory and a reversible migration plan.
3. Preserve existing identifiers, tenant boundaries, audit history, accounting invariants, consent records and retention obligations.
4. Keep BELYBUZ capabilities modular. Integrate them into the existing product only through explicit routes, authorization checks, schema compatibility tests and end-to-end coverage.
5. The current PROCHÉLIA Worker and D1 bindings are legacy runtime identifiers, not evidence that the product must remain branded PROCHÉLIA. Their change is a controlled cutover, not a prerequisite for the product identity decision.
6. Maintain independent test fixtures and isolated restore targets where useful; these are validation environments, not a second production product.
7. No production deployment, remote migration, live payment activation, destructive resource change or customer-data movement without explicit human approval and a successful rollback/restore rehearsal.

## Required cutover sequence

1. Inventory source repositories, Workers, D1 databases, R2 buckets, routes, domains, secrets by name only, Stripe configuration and external integrations. Record ownership, environment, jurisdiction and dependencies; never expose secret values.
2. Map each existing PROCHÉLIA component to its BELYBUZ role: retain, refactor, replace or retire. Identify duplicates and orphaned resources before changing anything.
3. Validate canonical migrations against a clean database and a copy of the actual intended target. Compare migration lineage and schema fingerprints; do not infer remote readiness from isolated CI.
4. Validate encrypted backups, checksums, retention/lock policy, EU jurisdiction and a full isolated restore, including application data and migration metadata.
5. Complete tenant-isolation, IDOR, session, accounting-ledger, authorization, rate-limit and authenticated end-to-end tests.
6. Complete Stripe Sandbox end-to-end flows, idempotency, webhook verification, refunds/reconciliation and negative-path tests. Keep live mode disabled.
7. Validate GDPR/legal basis, data minimization, retention/deletion/export, incident response, monitoring, capacity and disaster recovery.
8. Obtain independent review, protect the default branch, require successful CI and human review, then request explicit production authorization.

## Current known blockers carried forward

- GitHub default and working branches were previously observed without branch protection; no rulesets were present. The connected GitHub integration could not administer branch-protection settings.
- The previous audit found no dedicated BELYBUZ Worker or D1 in the connected Cloudflare account. Re-inventory before making any infrastructure decision.
- Previously inspected R2 buckets named with an EU suffix returned default jurisdiction in the unqualified detail calls; names alone do not prove EU residency. EU-qualified listing must be used to establish the actual bucket jurisdiction.
- The previous remote D1 migration histories did not match the canonical 37-migration isolated CI baseline.
- Existing backup objects had not undergone a complete decrypt, integrity and isolated restore validation.
- Stripe Sandbox end-to-end, independent security review and final compliance approval remained incomplete.

These findings are dated audit inputs and must be rechecked before action; they are not claims about the current live state.

## Release gate

**NO-GO** until every required cutover item has current evidence, all critical CI checks pass on the exact candidate SHA, a human reviewer approves the candidate, rollback and restore are proven, and an authorized human explicitly approves production. A green build alone is not a production GO.
