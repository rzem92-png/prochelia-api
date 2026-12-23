# BELYBUZ — Canonical Home Services rebuild

Status: architecture decision / implementation gate  
Scope: isolated API branch only. No production deployment, remote migration, payment activation, or merge.

## Verified canonical migration boundary

The canonical Preview migration chain on the audited main commit ends at
`0026_organization_resource_links.sql`. The migration guard expects exactly
27 canonical migrations. Home Services must therefore be introduced as a new,
additive migration numbered `0027`; it must not reuse or overwrite 0024, 0025,
or 0026.

## Non-negotiable integration contract

1. Preserve the canonical identity and membership vocabulary. Provider membership
   must use the canonical role/status contract (`PROVIDER` / `active`), not
   legacy aliases such as `INTERVENANT` / `ACTIVE`.
2. Every read and write is scoped by the authenticated organization/tenant.
   A caller-supplied organization identifier is never proof of membership.
3. Assignment acceptance is revalidated at write time: authenticated actor,
   active membership, assignment target, accepted quote, current provider
   qualification evidence, non-expired evidence, and non-suspended/non-revoked
   status.
4. Assignment creation and its audit event must be atomic. A failed audit write
   must roll back the state transition.
5. Acceptance is idempotent and concurrency-safe. A conditional state transition
   or unique constraint must ensure that only one provider can win an assignment.
6. A provider not designated for the assignment cannot accept it. A provider
   suspended or whose evidence was revoked after proposal must be rejected.
7. No runtime DDL. All schema changes are versioned migrations and tested against
   the actual canonical migration chain.
8. No payment movement is part of this increment. Finance remains fail-closed.

## Required implementation sequence

- [ ] Inspect the canonical D1 migration definitions and identify the exact
      membership, organization, user, quote, qualification, and audit tables.
- [ ] Write migration 0027 additively, with foreign keys/indexes and constraints
      derived from those verified definitions (no guessed columns).
- [ ] Port the assignment acceptance policy into the actual Worker route.
- [ ] Wrap assignment state change and audit event in one D1 transaction/batch
      with conditional updates and idempotency.
- [ ] Add runtime tests for tenant A/B isolation, wrong provider, revoked or
      expired evidence, suspension, concurrent acceptance, duplicate request,
      and audit-write failure.
- [ ] Run migration-chain validation, SQL tests, Worker tests, and V7 security
      tests on the exact PR HEAD.
- [ ] Connect the frontend only after the API contract and authenticated
      end-to-end journey pass in an isolated Preview environment.

## Release gates

This work is not production-ready until the exact-HEAD CI is green, the full
authenticated Pages/BFF/Worker/D1 journey is demonstrated with synthetic
accounts in two isolated organizations, and security/backup/restore/compliance
evidence is reviewed. Human QA staffing must be confirmed separately; a playbook
or automated tests do not mean an independent human team is mobilized.

Production remains NO-GO. No remote migration, merge, deployment, real payment,
or secret change is authorized by this document.
