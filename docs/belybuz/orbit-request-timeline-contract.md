# ORBIT request timeline — event and privacy contract

Status: specification only; no persistence or route integration.

## Invariants
1. The request's current state is a projection of a valid append-only event history; state changes and event append must commit atomically.
2. Each request event increments the request version exactly once. Event version is unique per request and strictly monotonic.
3. Events are scoped by tenant and request. Every read/write verifies the authenticated actor's current membership, request owner/access and tenant.
4. Client input cannot set event ID, actor ID/role, tenant, timestamp, previous/new state, version, approval, evidence, or internal reason.
5. The transition policy is evaluated server-side before appending.
6. Events cannot be edited or deleted by ordinary actors. Corrections use a new compensating event with an explicit reason and audited authority.
7. Idempotency and optimistic concurrency are required: a transition must supply the expected version; stale writes return a conflict without side effects.
8. No event can imply that a tool is released unless the release gate and required evidence have been independently validated.

## Event envelope (proposed)
- event_id: generated server-side, unique.
- request_id: immutable request reference.
- tenant_id: trusted scope.
- request_version: resulting request version.
- event_type: allowlisted transition or approved non-state event.
- from_status / to_status: controlled values, nullable only for creation.
- actor_id / actor_type: derived from verified server context.
- occurred_at: server timestamp.
- reason_code: bounded allowlist.
- public_message: optional bounded text that is sanitized and suitable for creator display.
- evidence_refs: references to approved evidence only, not arbitrary URLs or client claims.

## Creator-facing projection
Expose only a small safe projection: request ID, status, version, created/updated time, approved public message, and next-step guidance. Never expose internal actor details, private comments, security findings, logs, prompts, other tenants' information, secrets, or raw evidence.

## Suggested lifecycle presentation
- Received / Triage / Discovery: request acknowledged and being assessed.
- Existing solution: present the approved public tool and clear next steps.
- Clarification needed: ask one bounded question; let the creator edit only allowed fields.
- Candidate gap / Product spec: communicate that a capability is being considered, not promised.
- Prototype / tests / security review / preview: show controlled progress without promising availability or dates.
- Blocked / paused / rejected: provide a safe reason category and appeal/feedback path where appropriate.
- Available: only after approved release evidence; communicate scope, eligibility, costs, privacy, limits, and support route.

## Persistence contract (not implemented)
- Transactionally append event and update current request state/version.
- Unique (request_id, request_version) plus unique event ID.
- Verify expected version under atomic transaction/compare-and-swap.
- Maintain access-control checks on event history, exports, notifications and support views.
- Apply retention, export, erasure/legal-hold policy after privacy/legal review; event immutability must not override data-subject rights.
- Audit event reads/exports of sensitive histories; avoid logging message content or raw evidence.

## Non-goals
This is not a promise of implementation. No D1 schema, API, auth, notifications, AI, build, release, or production behavior is created by this specification.