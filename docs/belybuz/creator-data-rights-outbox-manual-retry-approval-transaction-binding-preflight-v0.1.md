# Manual retry approval-to-transaction binding preflight v0.2

## Scope

Pure sandbox composition of the existing manual-retry approval-quorum, approval-freshness/revocation-claim, state-transition, idempotency/replay and atomic transaction-plan preflights. It binds a proposed request and review metadata to one derived request hash, transition fingerprint, idempotency fingerprint and transaction ID.

## Checks

- exact own-data snapshots; unknown fields, accessors, Proxy get traps and sparse/non-native arrays fail closed
- scope, request ID, requester, dead-letter fingerprint and purpose binding
- two supplied approval views have identical reviewer identities and approval times
- quorum approval snapshots carry explicit allowlisted role claims; the transition actor's claimed role must exactly match that actor's quorum role claim
- the actor role claim is included in the canonical approval fingerprint and the transition fingerprint
- quorum and freshness candidates run independently over sanitized copies
- approval bundle fingerprint is recomputed from normalized snapshots and must match the request
- requester cannot be the queue-transition actor; actor must be a supplied approver with a claimed supervisor/compliance role
- transition is limited to `approved -> queued_for_manual_retry_review`, after approvals, with a recomputed binding fingerprint
- idempotency/replay candidate must match the derived request fingerprint; prior duplicate/completed replay blocks
- atomic plan must bind derived request/idempotency hashes and transaction ID; operation order/scope is checked by the existing preflight
- transaction planning follows transition and expires no later than the request

## Non-claims

Reviewer identities, roles, approvals, revocation claims, fingerprints and policy are caller-supplied. The role match is a consistency binding only, not role verification. This does not authenticate actors, prove approval authority, verify authoritative revocation, persist idempotency, advance state, prove storage atomicity, schedule retries, dispatch, mutate or authorize execution.

## Validation

Dedicated isolated tests exercise cross-binding, scope mismatch, requester/actor separation, quorum/freshness, role-claim mismatch, duplicate replay, chronology, transaction fingerprints and hostile descriptors. Exact-head BELYBUZ, V7 and Worker validation are required. Draft/sandbox only; no merge, deployment, external effects or Production writes.
