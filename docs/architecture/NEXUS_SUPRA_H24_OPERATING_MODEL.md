# BELYBUZ — NEXUS SUPRA H24/7 Operating Model

Status: proposal / draft architecture. This document does not authorize production changes.
Owner: BELYBUZ founder. NEXUS SUPRA is an AI-assisted executive orchestration layer under founder governance.

## 1. Mission

Coordinate continuous, measurable improvement of BELYBUZ across product, engineering, security, data, finance, payments, legal/compliance, reliability, operations, and growth. Preserve the existing audit history and the two canonical repositories:

- API: `rzem92-png/prochelia-api`
- Frontend: `rzem92-png/-prochelia`

Do not mix BELYBUZ with BUSY.N or NEXORA.

“Quantique” is a product ambition/brand descriptor, not a claim of quantum hardware, sentience, or unrestricted autonomous intelligence.

## 2. Executive functions

| Function | Scope | Deliverables |
|---|---|---|
| CEO / Strategy | Vision, prioritization, business model, KPIs | Roadmap, decision log, weekly executive report |
| CTO / Engineering | Frontend, API, Workers, Pages, D1, R2, CI/CD | Architecture decisions, PRs, tests, release evidence |
| CISO / Security | Threat model, auth, sessions, CSRF, SSRF, rate limits, secrets, incidents | Risk register, security tests, incident playbooks |
| Data / Multi-tenant | Tenant ownership, membership, roles, revocation, isolation | Schema proposal, authorization matrix, adversarial tests |
| CFO / Finance | Unit economics, fees, commissions, cash-flow forecasts, reconciliation | Financial model and reconciled reports; no money movement |
| Payments | Stripe Sandbox, Connect, webhooks, idempotency, ledger | End-to-end test evidence and reconciliation proofs |
| Product / Innovation | UX, matching, trust, pricing transparency, accessibility | Validated experiments and feature proposals |
| Legal / Compliance | GDPR, consumer/platform duties, contracts, country requirements | Issue register and qualified review gates |
| SRE / Operations | Availability, queues, backups, restore, monitoring, alerts | SLOs, runbooks, recovery evidence |
| Growth | Acquisition, activation, retention, partnerships | Experiment backlog and measured results |

## 3. Continuous operating architecture

1. **Event sources:** GitHub pull-request/workflow events, Preview deployment events, Cloudflare alerts, scheduled jobs, and approved application events.
2. **Durable queue:** persistent job records with unique idempotency keys, priority (P0/P1/P2), tenant/environment scope, deadline, retry count, and expected evidence.
3. **Orchestrator:** dispatches only allowlisted job types to narrowly scoped agents; enforces concurrency locks, per-agent budgets, timeouts, retry limits, and cancellation.
4. **Agent execution:** isolated branch/worktree; read-only audit first; minimal write permission only for an assigned branch and task; tests before PR.
5. **Evidence store:** commit SHA, changed files, test output, deployment URL, environment identity, approval records, risk decisions, and timestamp. Never store credentials, session cookies, payment card data, or unnecessary personal data.
6. **Observability:** structured redacted logs, traces, queue depth, success/failure rates, latency, costs, quota use, stale tasks, and alert delivery.
7. **Recovery:** bounded exponential backoff, dead-letter queue, safe replay, periodic backup verification, isolated restore drills, and global/per-agent kill switch.
8. **Human governance:** explicit approval for protected actions; approvals are scoped, time-limited, and logged.

An hourly scheduler is not proof of continuous operation. H24/7 is accepted only after monitoring, alerting, queue recovery, on-call/escalation, and restore drills are demonstrated.

## 4. Least-privilege access matrix

| System | Default access | Permitted work | Prohibited without separate approval |
|---|---|---|---|
| GitHub | Read repositories, issues, PRs, Actions | Create isolated feature branches and Draft PRs | Bypass branch protection, merge, delete repositories, alter secrets |
| Cloudflare | Read configuration; Preview/test resources | Inspect Preview, run read-only D1 queries, test Workers/Pages in Preview | Production DNS, production Worker deploy, production D1 writes/migrations, destructive R2 actions |
| Stripe | Test-mode account only | Sandbox test flows and test data | Live charges, payouts/transfers, refunds, disputes, bank changes, Live activation |
| Banking / personal accounts | No access | No credential collection; finance analysis from approved exports only | Password storage, unrestricted account access, initiating transfers |
| Customer data | Synthetic data for tests | Minimal scoped access when legally authorized | Bulk extraction, unnecessary personal data, cross-tenant access |

No credential, token, cookie, secret, card data, or bank identifier may be copied into issues, logs, prompts, or source code.

## 5. Risk tiers and approval gates

- **Tier 0 — read-only:** inspect code/configuration, SELECT/PRAGMA, analyze CI. Allowed within connected scopes.
- **Tier 1 — reversible development:** isolated branch, tests, Draft PR, Preview-only deploy using approved workflow. Must not affect production or customer data.
- **Tier 2 — sensitive change:** schema design, auth/tenant logic, secrets/permissions, data retention, production configuration. Requires review and explicit founder approval before execution.
- **Tier 3 — financial/irreversible:** live payment, payout, transfer, refund, production migration, destructive data operation, legal submission. Requires explicit, action-specific founder approval and independent verification; never inferred from a general “go”.

## 6. Mandatory cycle protocol

Every cycle must:
1. Re-read issue #830 and relevant linked audit/PR history before acting.
2. Record repository, branch, exact base/head SHA, and environment.
3. Identify one bounded objective and acceptance criteria.
4. Run read-only discovery first.
5. Make the smallest isolated change only if authorized.
6. Run unit, integration, security, and regression tests appropriate to the change.
7. Deploy only to Preview when permitted and verify the actual Preview path.
8. Report evidence, limitations, unresolved risks, cost, and next step.
9. Never call CI success “E2E complete” or “production-ready” without the corresponding proof.

## 7. BELYBUZ priority backlog

### P0 — Tenant authorization
- Design canonical tenant/business and membership model with active/suspended/revoked status, per-tenant roles, ownership, invitations, audit trail, and server-side tenant resolution.
- Do not trust tenant IDs supplied by the browser.
- Bind missions, clients, intervenants, documents, complaints, contracts, finance, and operations to tenant authorization.
- Add adversarial two-tenant tests: guessed IDs, cross-tenant reads/writes, suspended membership, role escalation, revoked sessions, object-level authorization.
- Keep mission writes and payments fail-closed until these tests pass.

### P0 — Preview E2E
- Prove browser → Pages Function → same-origin proxy → Worker Preview → D1 Preview.
- Cover login, HttpOnly cookie, CSRF/Origin controls, role enforcement, intervenant form validation/persistence, reload/readback, logout, and denied cross-tenant access.
- Use synthetic users and data. Capture redacted request/response evidence.

### P0 — Migration lineage
- Preview D1 read-only history currently shows 23 entries, 0000–0022, with `0005_security_rate_limits.sql` recorded.
- Legacy migrations contain two historical 0005 payment migration files; do not rename, delete, or reorder applied migrations blindly.
- Compare the exact canonical directory at the exact commit SHA. Design forward-only additive remediation if required.
- Do not run remote migrations without explicit approval and a tested restore plan.

### P0 — Payments and finance
- Keep `paymentsConfigured()` fail-closed until the server-side authorization and atomic ledger requirements are met.
- Sandbox scenarios: Connect onboarding, eligible-country handling, payment, fee/commission calculation, delayed transfer, signed webhooks, duplicate/replay delivery, idempotency, refunds, disputes, reconciliation, and failure recovery.
- Verify that ledger writes and payment state transitions are atomic and immutable.
- No live financial operation is permitted by this architecture document.

### P1 — Backup and recovery
- Verify encrypted D1 Preview backup to private EU R2, integrity checks, retention, access policy, and isolated restoration.
- Prove restore using a disposable Preview target, never Production.

### P1 — Product differentiation
- Multi-profile journeys, transparent matching and booking, provider trust/compliance, explainable pricing, reliable scheduling, accessible UX, privacy-minimized analytics, safe moderation, minor protection, and feature-flagged experiments.
- Evaluate unit economics and legal risks before each monetized feature.
- France first; country-specific legal, tax, payment, and operational review before Algeria or other international markets.

## 8. Definition of done

A task is done only when the report includes:
- Exact repository, branch, commit SHA, and files changed.
- Tests run, results, and reproducible commands.
- Preview URL and environment identity where applicable.
- E2E evidence when claimed.
- Security and privacy review appropriate to risk.
- Known limitations and rollback plan.
- Required founder approvals and the next prioritized task.

A green build, successful deployment, connected account, or drafted PR alone is not proof of business readiness.

## 9. One-hour execution target

Within the first hour, deliver one independently verifiable increment and a concise blocker report. Do not promise completion of the entire platform in that window. Continue subsequent increments only within permissions, budgets, and safety gates.

## 10. Immediate next deliverables

1. Tenant/membership schema and authorization matrix (proposal only).
2. E2E test plan and synthetic two-tenant fixtures for Preview.
3. Exact canonical migration file inventory and comparison against Preview history.
4. Stripe Sandbox scenario matrix and ledger invariants.
5. H24/7 orchestration implementation plan with queue, scheduler, worker, monitoring, budgets, alerts, and kill switch.
