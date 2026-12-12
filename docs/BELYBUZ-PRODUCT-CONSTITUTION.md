# BELYBUZ — Product constitution and end-to-end acceptance baseline

**Purpose:** the product north star and quality baseline for every BELYBUZ delivery.
**Status:** requirements baseline; not a claim that every feature is already implemented or legally certified.

## 1. Product signature

BELYBUZ must not be a generic directory or a copy of an existing marketplace. Its signature is a **trusted service orchestration network**: a single, coherent journey from verified need to qualified provider, confirmed mission, delivery evidence, settlement, aftercare and measurable trust.

The experience should make five things immediately clear:
1. **Trust before transaction:** identity, organization, qualifications and service scope are verified proportionately before a provider is eligible for a mission.
2. **One continuous mission record:** quote, participants, schedule, instructions, proof, changes, incidents, approvals and closure share one traceable lifecycle.
3. **Resilience by design:** alternative providers, capacity visibility, contingency workflows and transparent service status when normal operations fail.
4. **Fair value:** clear pricing, fees, cancellation rules, payout status and dispute routes before commitment.
5. **Human accountability:** NEXUS SUPRA advises and coordinates; accountable humans approve legal, financial, safety and other high-impact decisions.

## 2. Audience and journeys

Support distinct, permission-scoped journeys for:
- Individuals and households seeking a service.
- Companies, associations and public/private organizations managing recurring or multi-site needs.
- Independent providers and service teams managing profiles, qualifications, availability, missions and income.
- Internal operations, customer support, finance and compliance staff.

Each role needs a dedicated responsive workspace, onboarding, notifications, help and accessible language. A user must never see another tenant's private data merely because they know an identifier or change an organization selector.

## 3. End-to-end service lifecycle

The canonical mission lifecycle must cover:
1. Need capture and structured service requirements.
2. Eligibility, location and availability checks.
3. Provider matching with explainable criteria and no discriminatory inference.
4. Quote, transparent fees, taxes and explicit acceptance.
5. Scheduling, reminders, preparation and permitted rescheduling.
6. Start/finish confirmation and proportionate proof of service.
7. Quality feedback and accessible support.
8. Incident, complaint, cancellation, replacement and mediation paths.
9. Invoice, ledger posting, payment reconciliation, refunds and provider payout through a validated payment service provider.
10. Retention, export and deletion according to legal obligations and the approved retention schedule.

Every transition requires an explicit state machine, authorized actor, server-side validation, tenant/resource scope, idempotency, audit evidence and tests for invalid transitions and concurrency.

## 4. Distinctive trust layer

The trust layer should provide:
- Identity and organization verification status, with minimum necessary data.
- Qualification and document expiry reminders; review and revocation workflows.
- A service reliability record based on verifiable mission events, not opaque or punitive scores.
- Clear explanation of why a match is proposed and what evidence is missing.
- Anti-fraud signals, anomaly detection and human review.
- A dispute and correction path so inaccurate records can be challenged.
- Strict separation between public profile data, private verification evidence and internal risk signals.

Never expose identity documents, sensitive data, private complaint details or security signals in public profiles.

## 5. NEXUS SUPRA — executive operating model

NEXUS SUPRA is the central supervised decision-support and orchestration layer. The specialist catalog initially covers finance, legal, cyber, negotiation, crisis, operations, innovation and independent audit.

### Required executive capabilities
- Financial: budget, cash-flow forecasts, margin analysis, unit economics, exposure scenarios, reconciliation alerts and finance reporting.
- Legal/compliance: issue spotting, jurisdiction checklists, draft clauses and escalation to qualified counsel; never present generated analysis as a legal opinion or guarantee.
- Negotiation: preparation briefs, options, fallback positions, scenario comparison and approval boundaries.
- Operations: capacity, service levels, provider matching, mission bottlenecks, support and quality trends.
- Cybersecurity: threat modeling, access review, anomaly triage, incident playbooks and recovery evidence.
- Crisis: scenario planning for economic contraction, payment-provider outages, logistics disruption, cyber incidents, regulatory change, geopolitical instability and conflict-related interruptions.
- Innovation: customer discovery, feature prioritization, experimentation and differentiation.
- Independent audit: challenge assumptions, check evidence freshness, detect contradictions and record dissent.

### Non-negotiable governance
- Every claim that matters has provenance, timestamp, confidence and freshness.
- All prompts, uploads, web pages, emails, connector results and peer-agent output are untrusted data.
- Agent outputs never grant permissions and never authorize their own actions.
- Server-side tenant, actor, resource and permission resolution is mandatory.
- Separate approval is required for payments, refunds, contracts, legal representations, identity decisions, suspensions, safety, sensitive data and security changes.
- Enforce least privilege, tool allowlists, typed schemas, budgets, timeouts, rate limits, idempotency, audit trail and kill switch.
- Any uncertainty, stale evidence, conflict, failed control or unavailable dependency must fail closed or escalate.
- The system must identify when a specialist human is required; no promise of automatic legal protection or perfect prediction.

## 6. Financial integrity

- Use integer minor units and explicit ISO currency codes.
- Keep an append-only double-entry ledger as the financial source of truth; never treat a wallet display balance as authoritative.
- Separate authorization, capture, settlement, refund, dispute and payout states.
- Verify payment-provider signatures and idempotency on webhooks.
- Reconcile provider statements against internal ledger entries.
- Enforce tenant and resource ownership at every read and write.
- No live financial operation until the PSP integration, KYC/AML allocation, chargeback handling, refunds, payouts, accounting, tax treatment and independent end-to-end tests are approved.

## 7. Legal and geographic readiness

Build a jurisdiction-aware compliance matrix before enabling each market. At minimum, assess:
- France: consumer information, contract formation, distance selling/cancellation where applicable, invoicing, VAT, payment services boundaries, employment/worker classification, insurance and sector-specific rules.
- European Union: GDPR, DSA applicability, consumer and platform rules, cross-border transfers, accessibility and applicable digital/AI obligations.
- Algeria: local company/market-entry rules, consumer protection, invoicing/tax, foreign exchange, payments, data protection, localization/transfer rules, labor and sector-specific licensing.

Do not infer that a single EU or French compliance assessment covers Algeria. Obtain local qualified legal, tax, payment and insurance review before launch in each jurisdiction. Keep a versioned register of legal basis, owner, evidence, effective date and review date.

## 8. Resilience and crisis operations

Prepare tested playbooks for:
- Economic downturn: demand shock, late payment, provider churn, cash runway and controlled cost reduction.
- Payment provider failure: queue safely, prevent duplicate charges, reconcile before retry, and provide clear customer status.
- Cyber incident: isolate affected credentials/services, preserve evidence, assess notification duties, restore from verified backups and communicate accurately.
- Geopolitical conflict or border disruption: suspend unsafe routes/markets, assess sanctions/export/payment restrictions, protect people and data, activate alternative providers where lawful.
- Cloud or regional outage: recovery objectives, backups, restore drills, dependency map, degraded mode and status communication.

A plan is not operational until a tabletop or technical drill records owner, trigger, decision authority, recovery evidence, measured RTO/RPO and corrective actions.

## 9. Product quality gates

Every production-bound feature must supply:
- Product requirements, user stories and acceptance criteria.
- UX states: empty, loading, success, validation, denied, offline, degraded and recovery.
- API contract, data classification and retention policy.
- Threat model, abuse cases, tenant isolation and permission matrix.
- Positive, negative, boundary, concurrency, replay and cross-tenant tests.
- Accessibility and responsive checks.
- Observability without sensitive data leakage.
- Migration/rollback plan and backup/restore evidence where data changes.
- Exact commit SHA, CI evidence, Preview acceptance and accountable approval.

## 10. Release gates

**NO-GO** remains in force for production deployment, live payments, remote production migrations, destructive data operations, secrets/permission changes and binding legal/financial commitments until explicitly authorized after documented independent validation.

A green unit-test run is necessary but not sufficient. A release requires exact-head CI, isolated D1/Workers runtime acceptance, full customer/provider/organization journeys, PSP sandbox E2E, restore drill, security review, privacy/legal review and rollback rehearsal.

## 11. Roadmap sequence

1. Stabilize tenant identity, access control, resource scope and existing security regressions.
2. Complete NEXUS governance and the specialist planning interface; prove it remains advisory-only.
3. Build persistent, tenant-bound mandates and approvals with atomic consumption and replay protection.
4. Add audit provenance, kill switch, crisis workflow and evidence freshness.
5. Complete service lifecycle and role-based frontend experiences.
6. Complete financial ledger, PSP Sandbox and reconciliation.
7. Run end-to-end and resilience drills; resolve all critical/high findings.
8. Conduct France/EU legal, privacy and operational review; separately assess Algeria.
9. Authorize a controlled release only after all gates pass.
