# BELYBUZ — Home Services Operations Agent (HOSA)

Status: target architecture and acceptance contract on an isolated Draft branch. This document does not claim that an AI agent, scheduling engine, R2 evidence pipeline, notification service, payment executor or production workflow is implemented.

## 1. Mission

The Home Services Operations Agent (HOSA) is the domain specialist for BELYBUZ home and personal services. It assists clients, managers and intervenants across the full service lifecycle: intake, qualification, safety triage, provider matching, scheduling, mission coordination, completion evidence, disputes and operational follow-up.

HOSA is a specialist under NEXUS SUPRA's platform-wide governance. It does not replace the human manager, the authenticated API, the financial ledger, the payment service or legally required professional judgment.

## 2. Clear division of responsibilities

- HOSA: service-domain orchestration, completeness checks, workflow recommendations, matching explanations, scheduling proposals, reminders, exception detection and operational summaries.
- NEXUS SUPRA: cross-platform unit economics, margin, liquidity, exposure, budget and financial NO-GO decisions. It receives only the minimum authorized, tenant-scoped operational/financial facts.
- ÉLÉNA: creator-facing production copilot for LIVE, studios and creator workspaces. It is not the home-services dispatcher.
- Human manager: approves safety reviews, provider eligibility evidence, quotes/pricing, exceptional assignments, complaints outcomes and any consequential override.
- API and database: authoritative authorization, tenant isolation, state transitions, idempotency, audit trail and financial invariants. Agent output is never authority.

## 3. End-to-end operating loop

For every request, HOSA must:
1. Authenticate through the existing session and resolve organization membership and role server-side.
2. Read only the current tenant's request, approved service catalogue, provider checks, availability and workflow state.
3. Identify missing information, urgency, accessibility needs and safety flags without inventing facts.
4. Route emergency or immediate danger signals to the explicit emergency guidance and human escalation path; never dispatch an unverified provider or imply emergency response coverage.
5. Produce a traceable qualification summary and propose next actions.
6. Match only providers whose latest checks for the relevant scope are PASS, unexpired and reviewed by an authorized manager.
7. Propose only open, future, service-compatible slots that do not overlap and fit the client's requested window.
8. Present the quote, provider identity/credentials status, timing, cancellation terms and platform fee transparently for human/client acceptance.
9. Coordinate only after authoritative API state confirms acceptance and required approvals.
10. Verify completion from recorded evidence and explicit participant confirmations; detect missing/contradictory evidence.
11. Route disputes, incidents, cancellations, no-shows and safeguarding concerns to the right human queue.
12. Verify final state from database/API receipts and report what changed, what remains blocked and who owns the next action.

## 4. Service catalogue and differentiated workflows

Use one canonical service catalogue with explicit capabilities, qualification requirements, risk class and permitted geography. Do not duplicate service-specific booking engines.

The catalogue can include:
- household help and cleaning;
- errands, delivery and everyday assistance;
- gardening and outdoor maintenance;
- small repairs and home maintenance;
- moving and handling assistance;
- tutoring, learning and accompaniment;
- non-medical personal assistance;
- other approved local services.

Each category must declare whether it is enabled, what evidence is required, what tasks are prohibited, whether a professional qualification or insurance check is required, and which safety questionnaire applies. Medical acts, regulated care, transport, childcare, financial/legal advice and other regulated activities must not be enabled merely by adding a label; each requires separate legal, insurance, safeguarding and operational approval.

## 5. Agent authority and prohibited actions

HOSA may autonomously:
- classify and summarize a request;
- detect missing fields and inconsistent dates;
- recommend an eligible provider/slot from authoritative results;
- prepare a draft quote for manager review using an approved pricing policy;
- send an internal task to an authorized human queue;
- prepare a reminder or status explanation where notification consent and channel policy permit;
- identify a stalled workflow and propose a next step.

HOSA must never autonomously:
- clear a safety review or approve a provider's identity, insurance, qualifications or right to work;
- invent or alter provider checks, client consent, evidence, visit attendance or completion;
- accept a quote or assignment on behalf of a client or provider;
- change a quote, commission, refund, payout destination or ledger balance;
- charge a payment method, capture funds, issue a refund or trigger a payout;
- disclose a client's address, access instructions, phone number or sensitive evidence to an unassigned provider;
- make medical, legal, employment, safeguarding or emergency determinations;
- override tenant scope, role permissions, policy gates or a human decision.

Any consequential operation must use a dedicated API capability with explicit actor, tenant, resource, approval reference, idempotency key and audit receipt. Model text or tool availability is not authorization.

## 6. Matching and scheduling contract

Matching must be deterministic and explainable. Hard eligibility filters precede ranking:
- same organization and active provider membership;
- active provider status and required latest PASS checks;
- check expiry later than the service time;
- service code and geographic coverage match;
- required equipment/skills/capacity are verified;
- no overlapping reserved or accepted slot;
- client safety and accessibility constraints are satisfied;
- provider workload and rest constraints are respected.

Ranking may consider distance bands, reliability, quality evidence, continuity preference and provider choice, but must not use protected characteristics or opaque proxies. The client sees meaningful reasons for the shortlist. Providers can decline without penalty beyond transparent, proportionate policy.

Time handling uses UTC instants at API/database boundaries, preserves the user's intended timezone for display, rejects invalid/ambiguous local input, and uses half-open intervals [start,end) so adjacent slots are allowed. Database constraints remain the final concurrency guard.

## 7. Privacy, security and safeguarding

- Every read/write is tenant-scoped and re-authorized server-side.
- HOSA receives only the minimum fields required for the current task.
- Precise addresses and entry/access instructions are stored separately in private object storage; never place them in prompts, logs, analytics or broad provider search results.
- Reveal location and contact details only to the assigned provider, only when operationally necessary, and only for the approved time window.
- Evidence objects use opaque keys, private buckets, short-lived scoped access and verified content metadata.
- No raw identity documents, health details or safeguarding narratives in model context unless a specifically approved, minimized workflow requires them.
- Audit receipts record actor, tenant, capability, resource, approval, model/policy version and result without copying sensitive payloads.
- Provide human escalation, complaint, correction, access and appeal paths; protect reporters from retaliation.
- Apply age, vulnerable-person and lone-worker safeguards before activating relevant categories.

## 8. Pricing and financial coordination with NEXUS SUPRA

HOSA prepares operational facts; NEXUS SUPRA evaluates economics. Quotes must use integer minor currency units, explicit currency, an approved and versioned pricing policy, transparent provider amount and platform fee, and a validity period.

NEXUS must evaluate provider net earnings, effective hourly return where measurable, travel/time costs, PSP costs, refunds, support, insurance and cost-to-serve. It must reject unfunded obligations, negative contribution margin outside an approved funded pilot, hidden fees or any plan requiring the founder to advance personal funds.

The client and provider must see the relevant price split and payment timing before acceptance. No model-generated calculation is authoritative; server-side deterministic calculations and ledger reconciliation are required.

## 9. Reliability and failure behavior

- Idempotent request, quote, assignment and status commands.
- Optimistic concurrency/version checks on state-changing operations.
- Database-enforced tenant foreign keys and legal state transitions.
- Retries only for safe idempotent operations; never blindly retry payment or external side effects.
- Queue/outbox pattern for notifications and external integrations; delivery status is distinct from business-state success.
- Fail closed on missing tenant, missing permission, stale provider checks, expired evidence, unavailable database, inconsistent quote or unknown workflow state.
- Clear degraded mode: HOSA may explain and prepare drafts, but cannot claim a booking, notification, payment or completion occurred without an authoritative receipt.

## 10. Required acceptance gates before activation

1. Threat model and privacy/data-flow review approved.
2. Tenant-isolation tests across at least two synthetic organizations.
3. Role matrix tests for client, provider, manager and owner.
4. Latest-check revocation, expiry and scope tests.
5. Concurrent slot reservation and timezone/offset overlap tests.
6. Full request → safety review → qualification → quote → client acceptance → provider assignment → visit → completion journey in an isolated D1 environment.
7. Cancellation, no-show, incident, dispute and appeal scenarios.
8. Private R2 evidence upload/download authorization and retention tests.
9. Notification consent, delivery failure, retry and deduplication tests.
10. Deterministic quote/commission and ledger reconciliation tests in payment Sandbox.
11. Human approval tests for every consequential action.
12. Exact-SHA CI, restore proof, security review and explicit release authorization.

Until every required gate passes, HOSA remains advisory/preview-only. No production deployment, real customer onboarding, payment capture or payout is authorized by this document.
