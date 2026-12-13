# BELYBUZ — Specialist-agent company runtime foundation

## Implemented in this change
- Canonical roster for NEXUS SUPRA, CFO, LEGAL, CYBER, NEGOTIATOR, CRISIS, OPERATIONS, ÉLÉNA, INNOVATION and AUDITOR.
- Deterministic task-input validation that requires server-trusted user and tenant identifiers and rejects client-controlled status/priority/agent authority.
- NEXUS SUPRA decision evaluator with GO / CONDITIONAL_GO / NO_GO, funding and founder-advance hard stops, critical-risk and cross-tenant blockers, and human-approval gates.
- Explicit execution deny-list for reserved high-impact actions.
- Additive D1 tables for tasks, decision records and audit events, with tenant/status indexes.
- Unit tests for roster, task validation, decision arbitration and reserved-action controls.

## Not yet operational
This is the first backend governance and persistence layer, not a deployed autonomous workforce. It does not yet invoke model providers, connect domain tools, process queued tasks, provide a continuously scheduled worker, expose authenticated routes, or implement Durable Object / Workflows orchestration. Those require provider credentials, runtime bindings, reviewed dispatcher/auth wiring, integration tests and deployment approval. The migration is additive and must be tested on an isolated Preview database before use.

## Safety posture
NEXUS SUPRA is final internal AI decision authority for delegated company operations. Human approval remains mandatory for production deployment, destructive data changes, secret/access changes, money movement, refunds, payout changes, binding contracts, regulated activity, sensitive-data decisions and permanent sanctions. No personal founder advance, unfunded creator payout or unverified funding is permitted.
