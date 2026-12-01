# ADR — CB-007 durable rights decision ledger v0.1

**Status: Draft / design only.** No backend, D1, routes, migration, production state, rights fulfilment or external side effect.

## Decision
The future authoritative rights-decision service must store proposal, approval, decision-event, idempotency and outbox records with tenant scope. A pure preflight cannot authorize; only a server-authenticated, live-rechecked, persisted quorum may finalize a decision.

## Atomic finalize boundary
In one transaction, after all guards pass:
1. Resolve server identity, tenant and ownership; never trust client actor/tenant fields.
2. Re-read request, proposal, policy, identity/role and legal-hold versions.
3. Re-check live authorization and revocation, conflicts/recusal, expiry and persisted quorum.
4. Compare-and-swap expected decision version.
5. Append immutable decision event with sequence/predecessor.
6. Update proposal state/version.
7. Insert scoped idempotency result and outbox intent.

Any failure rolls back all writes. External notifications, export, erasure, payment and other fulfilment happen only after commit through idempotent outbox consumers and separate authorization.

## Idempotency and concurrency
- Key scope: tenant + request + operation + key.
- Same key + same request fingerprint returns the original event/version.
- Same key + different fingerprint conflicts without mutation.
- Unique approval ID and actor per decision; distinct role quorum for denial, erasure or legal review.
- Stale version, duplicate sequence, revocation change or hold change fails closed.

## Data minimization
Ledger stores identifiers, status, role, reason code, time, counts, policy/version and cryptographic fingerprints only. Raw evidence stays in a separate private evidence service. Access and query logs must redact sensitive content.

## Required acceptance tests
The companion JSON lists the full matrix: tenant/ownership, CAS, idempotency, duplicate approver, role/quorum, conflict/recusal, stale/revoked authority, legal hold, concurrent finalize, event-chain, outbox rollback/retry, privacy and non-authorization.

## Blockers before implementation
Dedicated backend/repository, verified identity/tenant and ACL, authoritative IAM and revocation source, persistence/transaction semantics, legal validation, retention and privacy controls, staging E2E and independent security review. Do not select or wire a database until the ADR stack and ownership are approved.