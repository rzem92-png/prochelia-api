# BELYBUZ — Contrat de données conceptuel TRAME VIVANTE
Statut : proposition de contrat, non branchée au runtime et non validée juridiquement.

## Entités
- LivingThread: id, owner_id, status, title, intent, created_at, updated_at, version.
- LivingBrief: thread_id, goal, constraints[], success_criteria[], budget_visibility, schedule, privacy_policy, confirmed_at.
- ThreadParticipant: thread_id, user_id, role, invited_by, invitation_status, consent_version, joined_at, left_at.
- SkillNeed: thread_id, capability, evidence_requirement, priority, visibility.
- SkillOffer: participant_id, capability, evidence_refs[], verification_status, verified_at.
- WorkSession: thread_id, mode (ASYNC, LIVE_WORKSHOP, SERVICE_DELIVERY, REVIEW), starts_at, ends_at, access_policy.
- ThreadEvent: thread_id, actor_id, event_type, payload_ref, visibility, created_at, correlation_id.
- Contribution: thread_id, author_id, kind, resource_ref, provenance_ref, rights_status, attribution_choice.
- DecisionRecord: thread_id, proposal_ref, decision, decided_by[], rationale, decided_at.
- ResultCapsule: thread_id, artifact_refs[], summary, visibility, license_ref, approved_by[], published_at.
- ConsentRecord: subject_id, purpose, scope, version, granted_at, withdrawn_at.
- AuditRecord: actor_id, action, resource_type, resource_id, outcome, timestamp, trace_id.

## Invariants
1. Owner and tenant scope are checked server-side on every read/write; no client-supplied tenant id is trusted.
2. Every participant has explicit role and resource-level permissions.
3. Consent is purpose-specific, versioned and revocable where legally applicable.
4. Public visibility is opt-in and separate for brief, session, contributions and capsule.
5. A participant leaving does not erase audit obligations but stops future access according to policy.
6. Every asset carries provenance and rights state; unknown rights block publication/reuse.
7. A ResultCapsule cannot be published without explicit approvals required by the rights policy.
8. Service acceptance, payments, refunds, sanctions and dispute outcomes are never autonomous agent actions.
9. Events are append-only for audit, but correction events can supersede inaccurate data; deletion/retention policies must be implemented consistently.
10. Idempotency keys and optimistic concurrency prevent duplicate or conflicting writes.

## API boundary proposal
- POST /living-threads
- GET /living-threads/:id
- PATCH /living-threads/:id/brief
- POST /living-threads/:id/invitations
- POST /living-threads/:id/participants/:participantId/consent
- POST /living-threads/:id/sessions
- POST /living-threads/:id/events
- POST /living-threads/:id/contributions
- POST /living-threads/:id/decisions
- POST /living-threads/:id/result-capsules
- POST /living-threads/:id/close

No endpoint should be implemented until tenant isolation, authorization matrix, retention, event schema, rate limits, audit, idempotency, privacy and cross-tenant adversarial tests are designed and reviewed.

## State model
DRAFT → BRIEF_CONFIRMED → INVITATIONS_OPEN → IN_PROGRESS → REVIEW → COMPLETED
Alternative terminal or paused states: PAUSED, CANCELLED, ARCHIVED, DISPUTED.
Transitions require explicit actor permissions and valid preconditions. DISPUTED cannot be silently returned to COMPLETED; a reviewed resolution is required.

## Security test matrix
- Cross-tenant read/write denial for every entity and nested resource.
- Unauthorized participant role escalation denial.
- Invitation replay, consent replay and revoked-consent handling.
- Concurrent updates and idempotency.
- Private brief leakage through search, notifications, logs or previews.
- Unauthorized capsule publication and asset reuse.
- Malicious resource references and content injection.
- Participant removal and retention/deletion policy.
- Agent tool invocation cannot bypass user permissions.
- Dispute and payment state transitions require human-authorized workflow.
