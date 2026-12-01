# ORBIT creator appeal reviewer eligibility preflight

## Purpose
Validate a candidate independent appeal reviewer against minimal case metadata and a conflict-of-interest attestation. This is a pure preflight, not a reviewer assignment or authorization to begin review.

## Required checks
- Appeal is submitted/pending review; review is not started and no reviewer is assigned.
- The underlying decision is finalized and appealable.
- Appeal and decision IDs, creator, tenant, decision version and decision fingerprint match exactly.
- The request purpose and tenant/creator scope match.
- Actor has the appeal-reviewer role; actor, user and attestation reviewer IDs match.
- Candidate reviewer is not the creator, original decision maker or original reviewer.
- A no-conflict attestation has a fingerprint, policy version and timestamp; timestamp is after submission, not in the future and no older than 24 hours.
- Appeal review deadline has not expired.
- Evidence fingerprints are unique, well-formed and bounded. No evidence is fetched or exposed.

## Result limitations
A valid result means metadata and the submitted attestation structure passed preflight. It does **not** prove independence or grant reviewer authorization. Independent authorization, conflict verification, assignment, evidence access, adjudication, decision changes, notifications, audit persistence and appeal outcomes remain separate controls.

## Explicit non-authorizations
Reviewer assignment/start, evidence fetch/disclosure, adjudication, decision change, ranking, payment and execution are all false. This module has no storage, route, AI, external access or side effects.

## Integration gates
Persisted appeal/decision snapshots; authenticated tenant context; trusted conflict-of-interest source; independent authorization; least-privilege sanitized evidence access; audit and retention; race-safe review state; SLA/notification; appeal policy; legal/privacy/security review; end-to-end tests and rollback.
