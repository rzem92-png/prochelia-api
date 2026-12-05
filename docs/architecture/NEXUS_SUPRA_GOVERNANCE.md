# BELYBUZ — NEXUS SUPRA: architecture and operating governance

**Status:** proposal / architecture decision record (not deployed)  
**Scope:** BELYBUZ only. This document does not authorize production changes, live payments, migrations, or access to unrelated repositories.

## 1. Product objective

NEXUS SUPRA is the proposed executive-assistance system for BELYBUZ. It should continuously observe approved operational signals, identify anomalies, explain evidence, propose improvements, and coordinate specialist agents. “24/7” means durable scheduled/event-driven execution with monitoring and recovery—not an unconstrained process or a guarantee that every task completes without human intervention.

The system must distinguish observed facts from model-generated hypotheses, recommendations from approved actions, test-mode from live financial operations, and technical access from legal authority to act.

## 2. Specialist roles

| Agent | Responsibilities | Default permission |
|---|---|---|
| Executive Coordinator | Prioritize work, delegate bounded tasks, consolidate evidence and risks | Read + propose |
| Tech | Repository analysis, tests, dependency and deployment-readiness review | Read + propose PR; no production deploy |
| Security & Privacy | Threat signals, access reviews, tenant-isolation checks, incident triage | Read + propose containment; no destructive action |
| Finance | Reconciliation, fee/margin simulations, payment-state anomaly detection | Read-only; no payment, refund, payout, or pricing change |
| Strategy & Product | Product opportunities, service quality, market hypotheses for France and Algeria | Research + propose |
| Compliance & Governance | Approval records, audit trail, data-retention and policy checks | Read + block unsafe proposals |

Agents must not grant permissions to themselves, change their own policy, or delegate broader authority than they possess.

## 3. Cloudflare target architecture (subject to repo and account verification)

- **Workers:** authenticated API and agent entry points.
- **Agents SDK + Durable Objects:** durable per-agent state, coordination, and controlled callable operations.
- **Workflows:** long-running multi-step jobs with checkpoints, retries, and explicit approval waits.
- **Queues:** decouple event ingestion from analysis and prevent bursts from exhausting request paths.
- **Cron Triggers / Agent schedules:** periodic health and backlog checks. A schedule is not proof that a job ran; each run needs an execution record and alerting.
- **D1:** authoritative business state and audit metadata. Tenant-scoped queries must be enforced server-side.
- **R2 EU:** private encrypted backup/artifact storage only after retention, encryption, key-management, restore, and residency requirements are validated.
- **AI Gateway / model provider:** route and observe model calls, enforce budgets and provider controls. Never put secrets in prompts or logs.

This is a target design, not a statement that these bindings or services are already configured.

## 4. Identity, access, and tenant isolation

1. Every agent invocation has a service identity and a narrowly scoped capability set.
2. Human identity and active organization membership are resolved server-side from the authenticated session; never trust tenant IDs supplied only by the browser.
3. Every business object access is checked against the active tenant and the relationship graph (for example mission ↔ client ↔ intervenant ↔ company).
4. Cross-tenant negative tests are mandatory for reads, writes, exports, attachments, search, support tools, and financial records.
5. GitHub and Cloudflare access use dedicated least-privilege app/service credentials, environment separation, expiry/rotation, and audit logs. No personal super-token is exposed to a model.
6. Secrets are passed only through managed secret bindings; never committed, copied into D1, or included in model context.

## 5. Action policy

### Allowed autonomously after tests
- Read approved telemetry and repository metadata.
- Run isolated tests and static analysis.
- Open a draft PR with a bounded change and evidence.
- Create an incident or recommendation record.
- Notify an authorized operator of a detected issue.

### Requires explicit human approval
- Merge any PR.
- Deploy to staging or production where it can affect users or data.
- Apply remote D1 migrations, restore backups, change R2 retention or encryption, or delete data.
- Change account permissions, secrets, domains, DNS, or security policies.
- Change published prices, commissions, accounting entries, or customer-facing legal terms.
- Create, capture, refund, transfer, or pay out money; alter Stripe Connect or live-mode settings.
- Send legally or financially consequential communications.

### Prohibited
- Self-escalation of permissions or disabling audit controls.
- Unreviewed production writes or financial operations.
- Treating model confidence as authorization.
- Using production customer data for model training or unrestricted prompts.
- Claiming a backup is valid without a successful isolated restore test.

## 6. Stripe and financial controls

Stripe integration is not approved by this document. The payment model (including whether BELYBUZ is a marketplace and whether Stripe Connect is required) must first be explicitly confirmed and legally reviewed.

Required controls before any live flow:
- verified PSP adapter and signed webhook verification;
- idempotency scoped to tenant and operation;
- server-side validation of mission, client, intervenant, amounts, currency, fees, and payout eligibility;
- immutable double-entry ledger and reconciliation against PSP events;
- clear separation of authorization, capture, refund, transfer, and payout;
- sandbox end-to-end tests, dispute/refund/failure paths, and replay tests;
- explicit live-mode approval after security, accounting, and legal sign-off.

No agent may initiate a live financial action autonomously.

## 7. Observability and continuous operation

Every job records: run ID, trigger, agent version, policy version, tenant scope (non-sensitive identifier), inputs' provenance, tool calls, result, retries, cost, duration, approval state, and final outcome. Logs must redact personal data and secrets.

Operational requirements:
- bounded retries with exponential backoff and dead-letter handling;
- per-agent and global cost/usage budgets;
- alerting for repeated failures, unusual financial deltas, authorization denials, queue backlog, and missed scheduled runs;
- health checks and a documented pause/kill switch;
- human escalation path and incident runbook;
- periodic review of permissions and model/provider changes.

## 8. Delivery sequence and release gates

1. **Inventory:** confirm current Workers configuration, bindings, packages, environments, and repository ownership.
2. **Security foundation:** design and implement tenant membership and object-relationship authorization; add cross-tenant tests. Keep current fail-closed protections until tests prove the replacement.
3. **Agent read-only MVP:** add one coordinator with read-only telemetry, durable run history, cost limits, and alerting.
4. **Specialists:** add isolated Tech, Security, Finance, Strategy and Governance capabilities with separate tools and policies.
5. **Human approval workflow:** approvals for PR merges, deployments, data operations, and all financial actions.
6. **Staging validation:** isolated D1 migration/restore tests, R2 backup integrity and restore, API and browser E2E, security/privacy review.
7. **Production gate:** independent sign-off, rollback plan, observability, verified backups, and explicit owner authorization.

A stage is complete only with linked test evidence and a named approver. Passing CI alone is not production certification.

## 9. Current known blockers carried forward

- Tenant membership and mission/client/intervenant relationship authorization are not yet proven.
- Payment routes remain fail-closed; no validated end-to-end Stripe Sandbox or live flow is established here.
- D1 isolated restore and R2 encrypted backup/restore still require evidence.
- Frontend localStorage-backed workflows must not be represented as server-persisted records.
- Draft PRs #841, #842, #843, #844 remain subject to review; this document does not approve merging them.

## 10. Acceptance criteria for the NEXUS SUPRA MVP

- Read-only agent can run on a schedule and on selected events, persist a run record, and recover from transient failures.
- Each tool call is authorized by server-side capability checks and logged with redaction.
- Prompt injection in repository text, issues, or customer content cannot override tool permissions.
- Agent cannot access unrelated repositories, tenants, or secrets.
- Agent can draft a PR but cannot merge or deploy.
- Finance agent can explain and reconcile test data but cannot initiate payment/refund/transfer/payout.
- Pause switch, budgets, alerts, and human approvals are tested before enabling recurring operation.
