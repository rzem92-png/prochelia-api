# Manual retry approval-to-transaction binding preflight v0.1

## Scope

Pure sandbox composition of the existing manual-retry approval-quorum, approval-freshness/revocation-claim, state-transition, idempotency/replay and atomic transaction-plan preflights. It binds a proposed request and review metadata to one derived request hash, transition fingerprint, idempotency fingerprint and transaction ID.

## Checks

- exact own-data snapshots; unknown fields, accessors, Proxy get traps and sparse/non-native arrays fail closed
- scope, request ID, requester, dead-letter fingerprint and purpose binding
- two supplied approval views have identical reviewer identities and approval times
- quorum and freshness candidates run independently over sanitized copies
- approval bundle fingerprint is recomputed from normalized snapshots and must match the request
- requester cannot be the queue-transition actor; actor must be a supplied approver and claim a supervisor/compliance role
- transition is limited to `approved -> queued_for_manual_retry_review`, after approvals, with a recomputed binding fingerprint
- idempotency/replay candidate must match the derived request fingerprint; prior duplicate/completed replay blocks
- atomic plan must bind derived request/idempotency hashes and transaction ID; operation order/scope is checked by the existing preflight
- transaction planning follows transition and expires no later than the request

## Non-claims

Reviewer identities, roles, approvals, revocation claims, fingerprints and policy are caller-supplied. This does not authenticate actors, prove approval authority, verify authoritative revocation, persist idempotency, advance state, prove storage atomicity, schedule retries, dispatch, mutate or authorize execution.

## Validation

Dedicated isolated tests exercise cross-binding, scope mismatch, requester/actor separation, quorum/freshness, duplicate replay, chronology, transaction fingerprints and hostile descriptors. Exact-head P0, V7 and Worker validation are required. Draft/sandbox only; no merge, deployment, external effects or Production writes.


## Retention and legal-hold composition

The candidate now requires a scope-bound dead-letter record and retention-policy snapshot. Canonical record and policy fingerprints are recomputed, and active legal holds, expired retention, stale reviews, incomplete retry exhaustion or ineligible dispositions block before the approval/transaction candidate is returned. These remain caller-supplied claims; no authoritative legal-hold or retention source is queried.


## Dead-letter classification and separation of duties

The composed gate now runs the allowlisted dead-letter disposition candidate before retention and approval binding. Permanent failures, invalid payloads and authorization denials cannot be promoted to retry eligibility. The retention reviewer reference must be distinct from the requester, the quorum reviewers and the transition actor. These identities remain unauthenticated claims; the gate does not grant authority or execute a transaction.


## Record and retention snapshot binding

The approval fingerprint now includes the recomputed dead-letter record fingerprint and retention-policy fingerprint. Because the request fingerprint, idempotency fingerprint, transition fingerprint, transaction ID and transaction operations derive from that approval/request binding, a changed record or retention policy invalidates the previously approved transaction candidate. This is structural integrity only; caller-supplied policy and reviewer claims are not authoritative.
