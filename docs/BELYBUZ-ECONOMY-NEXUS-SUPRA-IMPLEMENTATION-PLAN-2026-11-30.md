# BELYBUZ — Economy & Nexus Supra implementation decomposition

**Date:** 2026-11-30  
**Status:** draft planning artifact; no implementation, finance forecast, legal certification or production authorization implied.  
**Parent requirements:** `docs/BELYBUZ-ECONOMY-NEXUS-SUPRA-VISION-2026-11-29.md`, issue #528, PR #529.

## 0. Decision invariants

1. BELYBUZ is open to people followed/appreciated for any lawful content, talent, personality, activity or community; professional creator status is not a prerequisite.
2. User earnings come from the user's own activity and transactions, not a share of BELYBUZ's corporate profit.
3. User monetization is optional and eligibility-gated; basic discovery/following is not pay-to-win.
4. BELYBUZ revenue is independently diversified. Platform fees, Premium, marketplace/services, partnerships, clearly labelled respectful ads and optional technology services must be disclosed and modeled separately.
5. No guaranteed earnings, false scarcity, fake engagement, manipulative pressure, pay-to-win ranking, exploitative monetization or minor monetization before a validated legal/safety gate.
6. Facts, assumptions, forecasts, and legal conclusions are separately labelled. No production claim without evidence.
7. Nexus Supra is least-privilege and approval-gated. H24/7 is an objective until schedule, liveness, connectors, alerts, failover, budgets and run evidence exist.

## 1. Workstream decomposition

| ID | Deliverable | Owner (proposed) | Dependency | Acceptance artifact | Gate |
|---|---|---|---|---|---|
| SPEC-01 | Product spec & user journeys | Product | Vision | Versioned PRD; journey maps; eligibility & UX | Draft review |
| SPEC-02 | Follow graph & notification controls | Product/Engineering | SPEC-01 | Profile/LIVE/event/series/challenge/community follow; granular prefs, quiet hours, opt-out, abuse tests | Preview only |
| SPEC-03 | Discovery fairness | Product/Data/Safety | SPEC-01 | Relevance, quality, diversity, emerging-talent signals; sponsor disclosure; bias/abuse tests | No paid visibility without explicit label |
| ECON-01 | User earning model | Finance/Product | SPEC-01 | Gross/net, fees, eligibility, settlement, refund, chargeback, tax info; no guarantees | Legal/Finance review |
| ECON-02 | Platform revenue model | Finance/Business | ECON-01 | Independent fee/Premium/marketplace/partner/ad/technology revenue models | Founder review |
| ECON-03 | Unit-economics model | Finance/Data | ECON-01/02 | Actuals vs assumptions; feature/cohort/country; conservative/base/upside | Data provenance review |
| PAY-01 | Ledger & PSP architecture | Finance/Engineering/Security | ECON-01/02; legal qualification | Immutable ledger, state machine, idempotency, settlement, reconciliation, refund/dispute | Sandbox only |
| PAY-02 | Payout eligibility and controls | Finance/Security/Legal | PAY-01 | KYC/KYB, age, country, account status, risk holds, maker-checker, limits | No live payout |
| SUPRA-01 | Capability & permission matrix | Security/Product | Vision | Read/write/approval/deny matrix, tool allowlist, policy engine | Independent review |
| SUPRA-02 | Audit, approvals, kill-switch & rollback | Security/Ops | SUPRA-01 | Append-only evidence, approval binding, stop control, safe retry, rollback drill | Preview |
| SUPRA-03 | Scheduler/liveness/alerts | Ops/Engineering | SUPRA-01/02 | Schedule evidence, heartbeat, connector health, alert receipt, failover and budget tests | No H24 claim before evidence |
| DATA-01 | Connector/data contracts | Engineering/Privacy | SUPRA-01; data inventory | GitHub, Cloudflare, Stripe Sandbox, telemetry; minimization, freshness, scopes, schema validation | Read-only first |
| TEST-01 | Security/finance/adversarial suite | QA/Security/Finance | All specs | Tenant isolation, replay, duplicate, tamper, fraud, refund, race, failure-mode tests | Preview |
| LEGAL-01 | Territory/model matrix | Legal/Privacy/Finance | Product/flow diagrams | Official sources, dates, scope, responsible owner, evidence, local counsel | PENDING_COUNSEL |
| OPS-01 | Reliability/cost/runbook | Ops/Finance | Architecture | SLOs, budgets, incident, restore, observability, rollback | Staging |
| REL-01 | Release gate | Founder + reviewers | All P0 | Exact commit/run/evidence, residual risks, approvals | Explicit human GO only |

## 2. Product specification minimum

### User types and eligibility
- Viewer/follower: follow any eligible profile, community, LIVE, event/series/challenge; monetization not required.
- User/participant: create and host lawful activity; eligibility depends on activity and territory.
- Monetizing user: opt-in, identity/age/tax/payment eligibility as required; visible fees, payout state, rights, restrictions and appeals.
- Business/organizer/partner: verification, contracts, sponsored-content disclosure and applicable professional obligations.
- Minor/vulnerable-user: age-appropriate experience; monetization disabled until all jurisdictional gates and guardian/consent controls are validated.

### Journey acceptance
- Follow/unfollow is reversible and idempotent.
- Notification categories have independent toggles, quiet hours, frequency controls and delivery preferences.
- Discovery exposes why content/profile was recommended at a high level; sponsored placement is labelled.
- Monetization onboarding clearly shows eligibility, fee schedule, gross/net calculation, payout timing, refund/dispute treatment and tax reporting before activation.
- Users can view transaction history, earnings states, holds, refunds, chargebacks and support/appeal route.
- No interface implies income, visibility or success is guaranteed.

## 3. Finance model — formulas and evidence

### Separate accounts/metrics
- **GMV:** total customer transaction value, not BELYBUZ revenue.
- **User earnings:** gross user entitlement minus disclosed fees, refunds, chargebacks, taxes/withholding and authorized adjustments.
- **Platform revenue:** recognized platform fees + Premium + marketplace/services + partnership/ad/technology revenue, each separately categorized.
- **Net platform contribution:** recognized platform revenue minus PSP costs, refunds/chargeback losses, fraud/reserves, infrastructure (video/bandwidth/R2/D1/Workers/AI), moderation/support, acquisition and other attributable costs.
- **Cash flow/runway:** actual cash receipts/payments, timing, reserves, taxes and liabilities; do not treat unsettled GMV as cash.

### Scenario model
For conservative/base/upside, document by feature, cohort and country: eligible users, activation, transactions/user, average order, GMV, take rate, refund/dispute rates, PSP pricing, payout costs, variable infrastructure, moderation/support, acquisition, tax and fixed costs. Each input records `value`, `unit`, `source`, `observed_at`, `period`, `confidence`, `owner`, `assumption_or_fact`. Forecasts are not actuals. No feature is activated solely because projected margin is positive.

## 4. Ledger / PSP safety architecture

- Use integer minor units + ISO currency; reject floating-point money.
- Immutable double-entry journal with balanced entries, stable event IDs, unique idempotency key, source reference, actor/tenant, timestamps and audit metadata.
- State machine separates authorization, capture, settlement, payout eligibility, payout submission, provider confirmation, failure, refund, dispute and reversal; never mark money moved from queued status.
- Server-calculated quotes and fee versions are immutable once accepted; client-supplied amount/fee/recipient is not authoritative.
- Reconciliation compares internal ledger, PSP reports, bank/payout states; detect missing/duplicate/mismatched transactions and keep unresolved items in suspense.
- Sandbox E2E only: success, declined, timeout, retry, duplicate webhook, signature failure, refund, partial refund, dispute/chargeback, payout pending/failure, reconciliation mismatch and recovery.
- PSP/provider must be legally authorized for target territory and activity. No BELYBUZ custody/escrow characterization without counsel/PSP validation.
- Payout/refund/treasury actions require risk policy, limits, idempotency, approval/dual-control as appropriate, audit trail and kill switch. No live action in this plan.

## 5. Nexus Supra permissions

| Capability | Default | Evidence/approval |
|---|---|---|
| Read approved GitHub code/issues/CI | ALLOW | Scope-limited connector |
| Read Cloudflare metadata and telemetry | ALLOW | Read-only token |
| Stripe Sandbox reads/tests | ALLOW | Sandbox account only |
| Draft report / create issue | ALLOW | Source + timestamp + confidence |
| Isolated allowlisted branch edits | CONDITIONAL | Policy allowlist + tests + diff review |
| Retry idempotent non-destructive job | CONDITIONAL | Retry budget, idempotency, failure classification |
| Draft PR | ALLOW | Exact commit, CI, risk report |
| Merge / deploy Production | DENY | Explicit human GO + separate credential/workflow |
| Live payout, transfer, refund, treasury write | DENY | Human approval, PSP controls, dual control |
| Secrets/permissions/access escalation | DENY | Human security administrator |
| Destructive D1/R2/tenant operation | DENY | Human approval + recovery proof |
| Legal conclusion or punitive user sanction | DENY | Qualified human decision |

Policy engine requirements: action + resource + environment + risk + data classification + reversibility + scope; deny by default; approvals bound to exact diff/commit/action/expiry; separate actor and approver; audit every decision; emergency kill switch; rollback plan; no approval bypass through retries.

## 6. Connectors and data contract

For every connector record: service, scopes, environment, owner, secret storage, last successful fetch, data freshness, schema version, rate limit, failure mode, alert, retention, fields allowed, purpose and access log.

- GitHub: repo/PR/CI only; no secrets retrieval; no auto-merge.
- Cloudflare: read-only metadata and Preview evidence first; Production mutation prohibited.
- Stripe: test/sandbox first; no live financial capability in Supra.
- D1/R2: metadata and approved read-only analytics only; minimize personal data and do not export raw identity/payment data.
- Telemetry: aggregated, pseudonymized where possible; no profiling/sanction decision solely by Supra.

## 7. Testing matrix

- Product: accessibility, consent, opt-outs, notifications, sponsor disclosure, discovery diversity, no pay-to-win.
- Economy: amount/fee/currency rounding, eligibility, negative balances, refund, partial refund, dispute, tax fields, settlement and payout states.
- Ledger: balanced entries, immutability, idempotency, concurrency, replay, ordering, reconciliation, missing provider events.
- Security: cross-tenant reads/writes, IDOR, spoofed identity/ownership, role bypass, webhook signature, rate limits, secret leakage, prompt injection in external data, tool allowlist bypass.
- Supra: least privilege, policy denial, approval expiry, approval binding, kill-switch, retry storm, connector outage, stale data, budget exceedance, alert delivery, rollback.
- Reliability: backups, restore, failover, queue recovery, dead-letter, timeouts, SLOs, cost ceilings.
- Legal/safety: territory gating, minor restrictions, regulated categories, disclosures, complaints, appeals, retention/deletion and data-transfer tests.

## 8. Ordered rollout

1. **P0 — Spec & evidence baseline:** PRD, contract/flow diagrams, model/territory matrix, data inventory, current blockers; no feature activation.
2. **P0 — Safety/security foundation:** tenant ownership, auth, policy engine, approval binding, audit, kill switch, privacy controls.
3. **P0 — Sandbox finance:** server quotes, ledger, PSP sandbox adapter, webhook/reconciliation/refund/dispute; tests and fake-data only.
4. **P1 — User economy pilot (Preview):** opt-in eligibility, disclosure, memberships/support/events/services; no minors; no payouts/live PSP until gates.
5. **P1 — Discovery/follow/notifications:** independent follow graph and granular settings; quality/diversity safety-tested.
6. **P1 — Supra read-only pilot:** approved connectors, evidence reports, scheduling, health/alerts and budgets demonstrated.
7. **P2 — Controlled low-risk automation:** isolated allowlisted PRs/retries, approval and rollback drills.
8. **Country expansion:** one territory/activity matrix, local counsel, PSP, tax, privacy and incident runbook per country.
9. **Production:** all release gates closed, independent review, founder's explicit written GO. NO-GO remains until then.

## 9. Required evidence ledger

Each task records: `id`, `owner`, `priority`, `repo/branch/commit`, `source`, `test/run`, `result`, `environment`, `date`, `reviewer`, `risk/residual`, `approval`, `rollback`. A green CI is code evidence only; it is not D1/PSP/legal/Production acceptance.

## 10. Immediate next tasks

- **SPEC-01:** draft PRD/user journeys with Viewer, Monetizing User, Organizer, Business, Community and Safety flows.
- **ECON-03:** build an assumptions/actuals template; no invented forecasts.
- **PAY-01:** produce ledger and PSP state diagram plus reconciliation schema.
- **SUPRA-01:** write machine-readable permission matrix and denial tests.
- **DATA-01:** inventory connector scopes and stale/missing Supra runtime.
- **LEGAL-01:** close territory/model questions only with official sources and qualified counsel.
- **TEST-01:** create sandbox-only test inventory with exact acceptance criteria.

Production, live payments, merges and deployments remain blocked by human authorization and existing security/restore/legal gates.
