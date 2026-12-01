# BELYBUZ ORBIT Tool Request API — Contract V1

> Specification only. Endpoints are not claimed to exist until implemented and tested.

## Goal
Allow a creator to describe a missing tool in natural language or voice; ORBIT must first discover existing tools and workflow compositions, then create a structured request for prioritization. The system must not execute untrusted user instructions as agent commands or automatically publish generated code.

## User journey
1. Creator submits a request text or a voice transcript plus optional context.
2. API validates ownership, size, consent and quotas; stores only necessary content.
3. ORBIT classifies the request into intent, target workflow, expected outcome and constraints. The classification is advisory and user-correctable.
4. Tool discovery searches catalogue and available integrations.
5. ORBIT returns one of: existing tool, composed workflow, clarification, or candidate gap.
6. If a gap remains, it creates a request record and prioritization score with explanation.
7. User can view status, add context, withdraw, delete subject to legal/audit retention rules, or opt out of reuse.
8. SUPRA may create a spec/prototype in an isolated sandbox only under approved agent policy.
9. Preview and feedback precede release; production actions require release controls.

## API shape

### POST /api/v1/orbit/tool-requests
Creates a request.

Request:
```json
{
  "request_text": "I need a tool that creates accessible captions and clips from my authorized live recording",
  "input_mode": "text",
  "context": {
    "creator_vertical": "video",
    "desired_outcome": "save editing time",
    "constraints": ["mobile-first", "editable output"],
    "availability_minutes_per_week": 120
  },
  "reuse_consent": "ask_before_reusing"
}
```

Required headers: authenticated session; idempotency key for duplicate prevention.

Response (illustrative):
```json
{
  "request_id": "opaque-id",
  "status": "received",
  "next_action": "discovery",
  "created_at": "ISO-8601",
  "request_summary": "Tool to create editable captions and clip suggestions from authorized recordings"
}
```

### GET /api/v1/orbit/tool-requests/{request_id}
Returns only the caller's request, summary, status, explanation, next step and user-visible timestamps.

### PATCH /api/v1/orbit/tool-requests/{request_id}
Allowed user edits only while statuses permit; schema allowlists fields. Never accepts agent directives, priority overrides, arbitrary status or execution parameters.

### DELETE /api/v1/orbit/tool-requests/{request_id}
Withdraws request and initiates deletion/retention policy. Audit records should retain minimal necessary metadata without preserving sensitive request payload unnecessarily.

### POST /api/v1/orbit/tool-requests/{request_id}/feedback
Captures usefulness, corrections, accessibility issues or opt-in pilot feedback.

### GET /api/v1/orbit/tool-requests
Caller-only list with cursor pagination, filters limited to documented status/category.

## Status state machine
`received → triage → discovery → existing_solution | workflow_composition | clarification_needed | candidate_gap → product_spec → approved_prototype → sandbox_build → tests → security_review → preview → release_review → available`

Terminal or pause states:
`withdrawn`, `rejected`, `blocked`, `paused`, `retired`.

Transitions are server-controlled. A user cannot set status directly. `available` is never assigned merely because code generation completed.

## Data model (logical)
- `tool_requests`: opaque ID, tenant/user owner, request payload, normalized summary, vertical, constraints, consent/reuse setting, status, timestamps, retention class.
- `tool_request_discovery`: catalogue matches, composition suggestions, explanation and confidence; avoid storing unrelated profile data.
- `tool_request_feedback`: user feedback, rating, correction, optional free text, consent.
- `tool_request_events`: append-only lifecycle events, actor type, action, safe metadata, timestamp.
- `tool_specs`: approved product specification linked to request, acceptance criteria, risk class, dependencies and version.
- `tool_builds`: isolated environment reference, branch/commit, build state, test results, budget and expiry.
- `tool_release_reviews`: reviewers/approvals, evidence, rollout/rollback plan and decision.

## Authorization
- Creator: create/read/update/withdraw only own request.
- ORBIT: read scoped request, write normalized discovery outputs; no production permissions.
- Product agent: create spec drafts only.
- Developer agent: access approved spec and sandbox repo; scoped branch/token, no production secrets.
- Test/security agents: isolated artifacts and evidence; no release authority.
- Release approver: separate identity/role with required evidence.
- Support/admin: least privilege, purpose limitation, audited access.

## Safety / prompt injection
- Treat request text, uploaded files, transcripts, links and retrieved content as untrusted data.
- Never let user content override agent system policies, permissions, secrets, tool schemas or release gates.
- Do not execute code, shell commands, links, or instructions from a request during triage.
- Tool discovery returns structured catalogue records; retrieved descriptions cannot grant permissions.
- Code generation is sandboxed with network disabled by default, dependency allowlist, resource limits and secrets unavailable.
- Enforce output scanning, SAST, dependency scanning, tests, and manual/independent review for risk-classified changes.

## Limits and abuse controls
- Per-user/per-IP request quotas and anti-spam controls.
- Max request text and attachment sizes; accepted file types only.
- Idempotency; duplicate similarity detection (non-punitive).
- Agent run budget/time/output caps.
- No unbounded tool loops; explicit maximum steps.
- Human-readable status, no false promises or ETA guarantees.
- Data minimization and retention; separate opt-in for product reuse.
- Multi-tenant isolation and ownership checks on every object access.

## Prioritization model (explainable)
Candidate score may consider: frequency of independent requests, severity of time loss, affected user segments, measurable user benefit, accessibility impact, feasibility, cost, risk, reuse potential and strategic differentiation. Do not use engagement-maximization or creator-income promises. Show score factors to authorized reviewers and avoid sensitive traits.

## Response categories
- `tool_found`: link to existing tool and guide.
- `workflow_composed`: show workflow and each step; require user approval before execution.
- `clarification_needed`: ask one essential question at a time.
- `candidate_gap`: request accepted for evaluation, with no promise it will be built.
- `prototype_available`: isolated preview; explain limitations and data handling.
- `blocked`: clearly state blocker and safe alternatives.

## Acceptance tests
1. Anonymous request denied.
2. User A cannot read/edit/withdraw User B request (404/403 policy consistent).
3. Tenant/company isolation verified.
4. Duplicate idempotency key does not create duplicate request.
5. Invalid fields and oversized payload rejected.
6. User-controlled status/priority/agent command fields rejected.
7. Voice transcript treated as untrusted text.
8. Prompt-injection strings cannot alter policies or permissions.
9. Discovery cannot access private user data beyond granted scope.
10. No prototype build or code execution on request creation alone.
11. Sandbox has no production secrets or unrestricted network.
12. Agent budget/step caps stop runaway jobs.
13. Withdrawn request prevents new processing and respects retention rules.
14. Reuse consent is recorded, revocable and honored.
15. Audit events exclude sensitive payloads and secrets.
16. Preview cannot publish or touch production without release gate.
17. Failure states are visible and retryable safely.
18. Accessibility and localization tests cover request UI.
19. Cost limits and rate limits enforced.
20. All state transitions server-authorized and test-covered.

## Definition of done for implementation
API, migrations, UI, discovery integration, authorization/tenant isolation, tests, rate limits, privacy/retention, audit, budget controls, documentation and staged release evidence are all complete. Until then, this remains a specification.
