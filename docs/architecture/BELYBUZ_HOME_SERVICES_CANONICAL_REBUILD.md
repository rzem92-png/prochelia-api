# BELYBUZ — Canonical Home Services rebuild

Status: architecture decision / implementation gate  
Scope: isolated API branch only. No production deployment, remote migration, payment activation, or merge.

## Verified canonical migration boundary

The canonical Preview migration chain on the audited main commit ends at
`0026_organization_resource_links.sql`. The migration guard expects exactly
27 canonical migrations. Home Services must therefore be introduced as a new,
additive migration numbered `0027`; it must not reuse or overwrite 0024, 0025,
or 0026.

The actual canonical contracts were inspected:
- `0023_organization_membership_foundation.sql` creates
  `organizations` and `organization_memberships`. Allowed membership roles
  include `PROVIDER`; lifecycle values are lowercase
  `invited`, `active`, `suspended`, and `revoked`.
- `0024_nullable_tenant_scope_columns.sql` adds nullable `tenant_id`
  references to existing business tables. It deliberately performs no
  ownership backfill; tenant-scoped handlers must fail closed for unmapped rows.
- `0025_payment_tenant_scope.sql` is reserved for payment tenant scoping.
- `0026_organization_resource_links.sql` adds organization resource links.

Therefore, do not treat 0024 as a provider-eligibility migration, and do not
assume a provider qualification table exists merely because the pure policy
module accepts a `providerChecks` input. The exact evidence source and schema
must be identified before implementing that query.

## Findings from the existing draft route

The draft route in PR #1131 contains a concrete vocabulary mismatch: its
assignment accept/decline handlers authorize the legacy role `INTERVENANT`,
whereas the canonical organization membership schema uses `PROVIDER`.
The route must resolve the authenticated user's active membership in the
selected organization and authorize against the canonical role, not rely on a
legacy role label.

The draft assignment-creation path also issues a D1 batch for the assignment
and audit event, then checks only whether the assignment row can be read back.
The rebuilt path must verify the outcome of both writes and ensure the audit
event is committed atomically with the state change. The acceptance transition
must revalidate eligibility at write time, not trust the earlier candidate list.

## Non-negotiable integration contract

1. Preserve the canonical identity and membership vocabulary
   (`PROVIDER` / `active`), not legacy aliases such as `INTERVENANT` /
   `ACTIVE`.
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

- [x] Inspect canonical migration boundary and organization membership contract.
- [x] Inspect the draft assignment route and record the role/audit-write gaps.
- [ ] Identify the real provider qualification evidence schema and its revocation
      semantics; do not invent a table or infer evidence from directory fields.
- [ ] Write migration 0027 additively, with foreign keys/indexes and constraints
      derived from verified definitions (no guessed columns).
- [ ] Port the assignment acceptance policy into the actual Worker route.
- [ ] Make assignment state change and audit event one verified atomic D1 batch,
      with conditional updates, idempotency, and race protection.
- [ ] Add runtime tests for tenant A/B isolation, wrong provider, revoked or
      expired evidence, suspension, concurrent acceptance, duplicate request,
      and audit-write failure.
- [ ] Run migration-chain validation, SQL tests, Worker tests, and V7 security
      tests on the exact PR HEAD.
- [ ] Connect the frontend only after the API contract and authenticated
      end-to-end journey pass in an isolated Preview environment.

## Release gates

This work is not production-ready until exact-HEAD CI is green, the full
authenticated Pages/BFF/Worker/D1 journey is demonstrated with synthetic
accounts in two isolated organizations, and security/backup/restore/compliance
evidence is reviewed. Human QA staffing must be confirmed separately; a playbook
or automated tests do not mean an independent human team is mobilized.

Production remains NO-GO. No remote migration, merge, deployment, real payment,
or secret change is authorized by this document.
