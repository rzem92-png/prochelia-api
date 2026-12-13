# BELYBUZ — Production Readiness Gap Matrix & Delivery Order

**Status:** engineering control document; draft only. This matrix is an evidence-based delivery plan, not a production approval, certification, or claim that the listed services exist.

**Scope:** only `rzem92-png/BELYBUZ-api` and `rzem92-png/-BELYBUZ`. Do not mix BUSY.N or NEXORA. BELYBUZ is the : treat both names as one product lineage. Preserve useful existing code, features and data while progressively transforming the product; do not treat BELYBUZ as an unrelated product or discard its assets.

## 1. Release posture

- Product direction: global creator, LIVE, interactive entertainment, creation, learning, events, commerce and community ecosystem.
- Signature: **« Travailler plus pour gagner plus »** — reward value and skill without pressuring people into excessive hours.
- Economic constitution: no founder personal cash advances; no creator payout from uncleared funds; every paid flow must have a positive, evidenced contribution-margin case or a finite, pre-funded and approved pilot.
- Current release state: **NO-GO for public production, real payments, irreversible data operations and production deployment** until all applicable gates below are evidenced on exact commits and environments.
- A draft, UI simulation, architecture contract, green unit test or successful build is not proof of an operational end-to-end feature.

## 2. Known baseline and evidence boundaries

| Area | Evidence currently available | What remains unproven |
|---|---|---|
| Adaptive creator workspace | Frontend PR #158; local profile/module composer and economic scenario simulator; exact-head CI reported successful for its recorded SHA | Durable persistence, connected API, real offers/orders, real rights verification, AI execution, ticketing, payment, publishing |
| LIVE Lab | Frontend PR #155; local effects and control-room prototype; exact-head CI previously successful | Camera/mic capture, media ingest/transcoding/playback, realtime audience, real moderation, invitations, storage, replay, payment |
| ÉLÉNA TRUST | Frontend PR #156 local panel; API role/control contracts exist in draft work | Real-time message ingestion, authenticated host commands, moderation engine, evidence, appeal workflow, human operations |
| NEXUS queue | Frontend PR #157 describes queue UI; Preview reports missing `NEXUS_SUPRA` Pages service binding and dedicated Worker not deployed | End-to-end specialist execution, tenant-scoped durable queue, operational monitoring and safe failure recovery |
| API contracts | API PR #957 documents workspace, commerce, ledger, rights and security boundaries | Complete route wiring, tenant context, production-grade ledger, PSP integration, real Preview E2E |
| ÉLÉNA/NEXUS strategy | API PR #958 blueprint and governance contracts | Connected assistants, real tool catalogue, authorization, authoritative state verification, outcome audit |
| CI | PR #957 has reported successful build/security runs on its recorded tested SHA | CI on the latest PR #958 SHA; latest frontend heads must each have exact-head checks |
| Data protection/recovery | Prior audits found unresolved migration and backup/restore qualification issues | Consistent encrypted backup, immutable retention, EU resource identity, isolated restore proof, tested RPO/RTO |
| Payments | Prior audit found no validated Stripe Sandbox E2E and `paymentsConfigured() === false` | PSP onboarding, webhooks, idempotency, ledger reconciliation, refunds, disputes, settlement and payout qualification |

Do not silently promote any item in the “evidence currently available” column into a production capability.

## 3. P0 — Security and identity foundations (block all sensitive workflows)

### 3.1 Server-side identity, tenant and workspace authorization
- Resolve authenticated user, active organization, workspace membership, role and permission on the server for every protected request.
- Do not trust browser-supplied organization IDs as authorization. Treat them only as selectors; derive and validate membership server-side.
- Enforce deny-by-default route/method policies, object-level authorization, least privilege and tenant-scoped queries.
- Add negative tests for cross-tenant reads/writes, guessed identifiers, stale sessions, revoked membership, role downgrade, CSRF, replay and organization switching.
- Reconcile the session resolver, route dispatcher, accounting module and all V7 routes before wiring commerce or ledger operations.
- Ensure logs and error responses do not leak secrets, personal data, tenant existence or internal stack traces.

**Acceptance:** automated tests prove that user A cannot read, mutate, enumerate or infer user B's organization/workspace resources across every sensitive route; authorization is rechecked at the service/data boundary.

### 3.2 Application and API security
- Strict input schemas, bounded request bodies, content-type validation, safe output encoding and consistent error envelopes.
- Rate limits by identity, tenant, route sensitivity and resource cost; abuse controls must work even when optional services fail.
- Session rotation, expiry, logout/revocation, secure HttpOnly/SameSite cookies, origin/CSRF policy and secure recovery flows.
- Secrets only in approved secret stores; rotation and least-privilege scopes; never print tokens in CI logs.
- Dependency and supply-chain scanning, lockfile integrity, SBOM, signed/reproducible build provenance where feasible.
- Security headers, CSP, upload scanning, MIME sniffing protection, malware quarantine and private-by-default object storage.
- Threat model for prompt injection, hostile uploads, malicious links, replayed voice, deepfakes, bot farms, scraping and denial-of-wallet attacks.

**Acceptance:** threat model reviewed; security regression suite passes on exact release SHA; no unresolved critical/high findings without documented owner, mitigation and explicit risk acceptance.

### 3.3 Privacy and data governance
- Data inventory, purpose/legal basis, minimization, retention/deletion schedule, access logging and data-subject request process.
- Separate account, payment, moderation, analytics, voice/video and AI context; restrict access by purpose.
- Consent and revocation for voice likeness, face/image, recordings, translation, AI processing and public reuse.
- No default retention of raw voice/video/transcripts beyond documented necessity; configurable retention and deletion evidence.
- Age-appropriate design, child safety, parental/guardian processes where legally required; no behavioural profiling or targeted monetization of minors without a reviewed legal basis.
- Processor/subprocessor register, data processing agreements, international transfer assessment and incident/breach response plan.

**Acceptance:** documented privacy review per launch geography and data category; operational deletion/export/access workflows tested; retention and consent controls verified.

## 4. P0 — Money safety and creator economics

### 4.1 Canonical money model
- Implement a double-entry, immutable, append-only ledger with integer minor units and explicit ISO currency.
- Separate estimates, pending funds, cleared funds, restricted/reserved funds, refunds, disputes, creator payable balances and platform cash.
- Every entry must include idempotency key, source event, actor, tenant, timestamps, currency, ledger account, correlation ID and reversal linkage.
- Reconcile ledger totals against PSP settlement reports and bank/provider statements; never use model-generated arithmetic as the ledger.
- Enforce no negative payable balances, no double payout, no payout before funds are cleared and eligible, and no founder-funded shortfall.
- Define reserve, refund, chargeback, tax/withholding and dormant-balance policies per jurisdiction.

### 4.2 PSP and checkout
- Sandbox first: hosted/tokenized payment collection; never store raw card data.
- Verify webhook signatures, event ordering, replay/idempotency, retries, duplicate delivery, timeouts and provider outages.
- Model payment intent → authorization/capture → cleared funds → order fulfilment → refund/dispute → settlement.
- Add reconciliation and exception queues with human review; no silent ledger repair.
- Test full journeys: ticket, preorder, membership, sponsorship, digital goods, replay, commission and creator payout eligibility.
- Production keys, live onboarding and live money movement remain disabled until written release approval and full certification.

### 4.3 Commercial decision gate
Before each paid feature, campaign or event, answer with evidence:
1. Who pays, when, and are funds cleared and available?
2. What obligations are created and are they fully funded?
3. Creator/intervenant net earnings and effective hourly return?
4. BELYBUZ contribution margin after PSP, tax, refunds, chargebacks, fraud, reserves, creator share, rights, delivery, media/AI, support and acquisition?
5. Low-sales, cancellation, refund, outage and cost-spike downside?
6. Could any scenario require founder personal money? If yes, NO-GO.
7. Is competitive superiority demonstrated by current like-for-like net evidence?

No guaranteed income, guaranteed company profit or unsupported claim of beating every platform.

## 5. P0 — Data durability, backup and recovery

- Reconcile canonical migration history between source, deployed Preview and recovery candidate before any migration.
- Never apply migrations remotely until tested against a sanitized clone and reviewed rollback/forward-recovery plan.
- Prove database backup consistency under concurrent writes; logical export alone is not sufficient proof of a consistent snapshot.
- Verify exact bucket name, account, jurisdiction, encryption/key lifecycle, retention/immutability, access policy and object integrity.
- Restore into an isolated, explicitly identified target; run schema, row-count, referential integrity and application smoke checks.
- Define and test RPO/RTO, restore runbook, operator access, alerting and periodic recovery exercises.
- Backups must be private, encrypted, integrity-checked and monitored; never delete legacy buckets or recovery candidates during qualification.

**Acceptance:** signed recovery evidence with source/target identities, timestamps, checksums, migration inventory, integrity results and measured recovery times.

## 6. P0 — Real LIVE and media platform

- Choose and qualify media ingest, transcoding, packaging, CDN delivery, adaptive bitrate, recording/replay and regional routing.
- Separate media delivery from realtime signaling, chat, presence, polls and moderation events.
- Define capacity and cost per stream-minute, viewer-hour, storage GB, egress GB and AI minute.
- Test network loss, reconnect, bitrate adaptation, regional failure, provider outage, abusive traffic and graceful degradation.
- Provide host controls, co-host/guest consent, waiting room, scoped stage permissions, revoke/leave/report, recording notice and replay rights.
- Captions/translation must show source language, uncertainty and fallback; preserve original content and obtain required consent. Never claim zero latency or perfect translation.

**Acceptance:** real device/browser E2E with actual ingest and viewers in isolated Preview/staging, load/soak/spike/failover tests, measured latency/quality/cost and documented degraded modes.

## 7. P0 — Trust, safety and moderation operations

- Authenticated host/operator command provenance; audience and guest speech/replay must never become privileged commands.
- Context-aware policy for harassment, threats, hate, spam, impersonation, sexual harassment and scams; distinguish quotation, criticism and counterspeech.
- Quarantine uncertain content; temporary scoped actions; permanent sanctions require trained human review.
- Clear report, appeal, evidence retention, guest protection and emergency stop.
- Creator blacklists must remain scoped to that creator's spaces; no hidden platform-wide bans.
- Define operational coverage, escalation SLAs, incident response, reviewer safety and quality sampling. AI is assistive, not infallible or a substitute for accountable human operations.

**Acceptance:** adversarial red-team suite, false-positive/false-negative evaluation, appeal workflow E2E, audit trail and staffed escalation process.

## 8. P1 — Product capabilities that make BELYBUZ distinct

Implement only behind an authoritative capability catalogue and per-role permissions:
- Unified identity, creator portfolio, reusable rights-aware asset library and workspace switcher.
- Adaptive workspaces for LIVE, music/audio, film/animation, gaming/esports, ARENA, events, learning, business/brands, makers/commerce, community, replay/licensing and custom projects.
- Creation pipeline: briefs, planning, scripts, storyboards, collaboration, versioning, draft recovery, captions, metadata, exports and publishing approvals.
- Revenue beyond gifts: memberships, ticketing, preorders, licences, replay/catalogue, sponsorship, services, commissions, courses and digital/physical goods.
- Creator discovery based on relevance and transparent opportunity signals; avoid pay-to-win ranking and opaque reach promises.
- Collaboration and guest workflows with invitation acceptance, expiry, permission scopes, revocation and abuse prevention.
- Accessibility by design: keyboard, screen reader, captions, contrast, scalable text, reduced motion and multilingual UI.
- Portable creator analytics showing reach, retention, conversion, costs, refunds, net earnings and effective hourly return with clear definitions.

Every capability must have owner, API contract, permission model, persistence, support path, limits, failure state, observability, cost model, tests and rollout/rollback plan before appearing as “available”.

## 9. ÉLÉNA and NEXUS SUPRA — governed, verifiable agents

### ÉLÉNA
- Same creator-facing identity across workspaces; context follows only authorized project and session state.
- Catalogue tools by permission tier: read/explain, prepare/draft, reversible scoped action, exact-confirmation consequential action, reserved human authority.
- Before/during/after LIVE: preparation, run-of-show, accessibility, guest workflow, moderation triage, incident support and post-event recap.
- Verify completed actions against authoritative application state; show evidence, errors, pending state and undo/revoke where possible.
- Never invent tool access, claim execution after a timeout or treat voice alone as authentication.

### NEXUS SUPRA
- Cross-platform budgets, cashflow, unit economics, pricing, creator net outcomes, media/AI costs, fraud/refunds, settlement and risk.
- Deterministic calculations with provenance, currency, timestamps, assumptions and reconciliation.
- Return GO / conditional GO / NO-GO with downside and stop conditions; cannot move money, change payout destination, refund, sign or make regulated legal/tax decisions.

### Joint governance
- ÉLÉNA frames creator/user value; NEXUS tests affordability, funding, risk and contribution margin.
- Human approval for consequential actions; every action has actor, scope, evidence, result and audit event.
- Tool unavailability or AI failure must fail closed for consequential actions and offer a safe manual path.

**Acceptance:** authenticated E2E tool execution in sandbox with permission-denial tests, replay/prompt-injection tests, tenant isolation, authoritative postcondition checks, audit review and kill switch.

## 10. P1 — Reliability, scale and operations

- Define service-level objectives, error budgets, uptime/latency/availability measures and status communication.
- Add structured logs, traces, metrics, privacy-safe audit events, dashboards and actionable alerts.
- Queue backpressure, retries with jitter, dead-letter queues, idempotent consumers and replay controls.
- Capacity tests for concurrent LIVE sessions, viewers, chat events, uploads, AI requests and payment webhooks.
- Cost guardrails per tenant and feature; rate-limit expensive AI/media paths and prevent denial-of-wallet.
- Incident commander, runbooks, on-call escalation, rollback, feature flags, maintenance mode and disaster recovery.
- Regional/data-residency strategy and vendor exit/export plans.

Do not advertise support for millions/billions of concurrent users without measured capacity evidence.

## 11. P1 — Legal, rights and international launch readiness

- Country-by-country launch matrix covering entity/contracting, consumer protection, platform obligations, DSA applicability, privacy, payments, tax, employment/contractor classification, IP, advertising, contests, minors and accessibility.
- Rights clearance for music, film, games, images, voices, samples, performances, brands, AI-generated content and contributor releases.
- Transparent terms, pricing, cancellation/refund, sponsorship/ad disclosure, creator agreements, complaints and dispute handling.
- Takedown, counter-notice/appeal, repeat infringement and evidence preservation workflows.
- No launch in a jurisdiction until local counsel and payment-provider eligibility have been reviewed.

## 12. P2 — Differentiation and long-term advantage

- Creator-owned portable catalogue and exportable audience/analytics where lawful and consented.
- Collaborative creation rooms, multi-creator projects and revenue split agreements with clear consent and audit.
- Reusable creation templates, rights-cleared asset marketplace and licensing tools.
- Skill/achievement pathways, verified portfolios and transparent challenge/ARENA rules.
- Optional fan clubs, community governance and member benefits without manipulative scarcity.
- Consent-based translation and accessibility that preserve original content and creator control.
- Discovery that balances relevance, emerging talent, safety, diversity and creator choice.
- Open, documented APIs and partner integrations with scoped credentials and revocation.

These are strategic opportunities, not claims of current implementation.

## 13. Required delivery discipline

For every change:
1. Identify exact repo, branch, base SHA, affected service and dependencies.
2. Write acceptance criteria and threat/abuse cases before implementation.
3. Make the smallest coherent change; do not edit the legacy BELYBUZ application blindly.
4. Add unit, integration, negative authorization, regression and where relevant browser E2E tests.
5. Run checks on the exact commit SHA and record run IDs/results.
6. Verify Preview behavior and real service bindings; mocks must be labelled as mocks.
7. Update docs, API contracts, migrations, observability, support and rollback together.
8. Keep feature flags off by default for incomplete or sensitive capabilities.
9. Never merge stacked PRs until their full dependency chain and base SHAs are reconciled.
10. No production deployment, live payments, remote D1/R2 writes, migrations, secrets changes or irreversible actions without separate explicit authorization after all gates pass.

## 14. Production release checklist — all required

A release owner must attach evidence for every applicable item:
- [ ] Scope, data flows, architecture and threat model reviewed.
- [ ] Exact-head CI green for API and frontend; required branch protection satisfied.
- [ ] Cross-tenant and object-level authorization tests pass.
- [ ] Real authenticated Preview/staging E2E passes on supported devices/browsers.
- [ ] PSP Sandbox full lifecycle and reconciliation pass; no live credentials enabled.
- [ ] Creator ledger balances and payout eligibility reconcile independently.
- [ ] No founder-funded exposure; every commercial obligation fully funded.
- [ ] Backup encryption, immutable retention and isolated restore drill pass.
- [ ] RPO/RTO and incident/rollback runbooks tested.
- [ ] Media/realtime load, soak, spike and failover tests pass for declared capacity.
- [ ] Trust/moderation, appeals, reporting and human escalation operational.
- [ ] Privacy, rights, minors, consumer, tax and jurisdiction reviews completed.
- [ ] Accessibility and localization acceptance completed.
- [ ] Monitoring, alerting, support staffing, status page and incident ownership ready.
- [ ] Feature flags, kill switches, rate/cost limits and rollback verified.
- [ ] Final written GO from accountable product, security, operations, finance and legal owners.

A missing checkbox or unverified claim means **NO-GO** for the affected capability. Release may be staged by capability and geography; it need not be an all-or-nothing launch.

## 15. Immediate next engineering sequence

1. Produce a complete API/frontend PR dependency graph; identify stale bases, duplicate prototypes and safe merge order. Do not merge automatically.
2. Close P0 identity/tenant authorization and route-policy gaps with exact-head negative tests.
3. Reconcile canonical D1 schema/migration history and qualify a safe isolated recovery process before any migration.
4. Implement the canonical ledger and PSP Sandbox lifecycle as isolated, tested services; no real money.
5. Build a real Preview vertical slice: account → organization/workspace → creator offer → buyer checkout sandbox → webhook → ledger → refund → reconciliation.
6. Add a real LIVE vertical slice only after media provider, consent, moderation and capacity design are selected and tested.
7. Connect ÉLÉNA/NEXUS to a permissioned tool catalogue and durable audit trail; never present local demo actions as completed work.
8. Run security, privacy, rights, accessibility, economic and operational release reviews.
9. Enable a limited, reversible production pilot only after all relevant gates pass and written approval is recorded.

**Current decision remains NO-GO for public production.** This document authorizes no merge, deployment, live payment, remote data operation or secret change.


## 16. Verified runtime baseline — product rename and capability gap

BELYBUZ is the . The existing API source and data are therefore part of the same product lineage, not an unrelated application to be separated or discarded. The source inspection of `src/index.js` on API `main` at SHA `44ec4433872be809174601416d86fd2a566f5270` found a runtime still labelled BELYBUZ V14.3.0 preproduction and containing the existing service-management domains (missions, intervenants, pricing, payments and operational cases).

This evidence means the current default runtime is not yet demonstrated to deliver the complete new creator/LIVE/interactive BELYBUZ experience. It does **not** mean the existing BELYBUZ capabilities are a separate product.

Required treatment:
- Maintain one product lineage and one current public brand: BELYBUZ. BELYBUZ may remain in historical code, migration records and internal compatibility references until safely retired.
- Inventory every existing route, table, workflow, user journey, permission and integration. Classify each as KEEP, ADAPT, REPLACE or RETIRE, with owner, dependencies, data impact and tests.
- Preserve existing users, records, contracts and operational workflows. No destructive rename, table deletion, route removal or data migration without a reviewed migration and rollback plan.
- Reuse sound foundations where appropriate, but do not assume legacy mission/payment modules meet creator commerce, ticketing, creator ledger or payout requirements. Prove each reuse against the new domain contract and security model.
- Define explicit bounded contexts and ownership for identity/organizations, creator workspaces, LIVE/media, commerce/orders, rights, Trust, creator ledger, analytics, ÉLÉNA and NEXUS SUPRA. Prevent ambiguous cross-domain writes.
- Create a compatibility and transition map: old route → new capability, old table → canonical owner, data transformation, dual-read/write policy if any, cutover, rollback and retirement criteria.
- Update user-facing brand, metadata, emails, URLs, legal terms and support surfaces to BELYBUZ only after consistency checks; preserve audit provenance and historical records.
- Build the BELYBUZ creator experience incrementally on the existing product foundation, with feature flags and isolated Preview/staging validation. Do not expose incomplete creator features as available.

**Release consequence:** the present default branch remains a preproduction runtime whose complete BELYBUZ creator-platform readiness is unproven. Do not send public traffic or activate production payments on the assumption that a rename alone delivers the new platform. First prove the integrated candidate and preserve continuity of existing data and services.

## 17. Mandatory transformation workstream — from existing BELYBUZ codebase to BELYBUZ

Before a release candidate is proposed, produce and review these deliverables:
1. **Capability inventory:** route/API catalogue, screens, scheduled jobs, database tables/indexes, storage objects, external providers, secrets by name only, roles and current user journeys.
2. **Reuse decision register:** KEEP / ADAPT / REPLACE / RETIRE with evidence, security review, owner and test coverage. No blanket rewrite and no blind reuse.
3. **Data lineage:** canonical D1 migration chain, deployed Preview/Production inventories, table ownership, personal-data classification, retention and backup/restore proof. Resolve migration drift before writes.
4. **Integration map:** API and frontend branches/base SHAs, Pages/Worker routes and bindings, service boundaries, CORS/origin policy, D1/R2/Queues/DO/media dependencies and environment-specific configuration.
5. **Vertical-slice acceptance:** authenticated account → organization/workspace → creator profile/project → rights-cleared offer → sandbox checkout → signed webhook → immutable ledger → refund/dispute → reconciliation; prove tenant isolation and no unfunded obligations.
6. **LIVE acceptance:** actual device capture, media ingest/transcode/delivery, chat/signaling, guest consent, host-only commands, moderation/appeals, replay rights, regional resilience and measured per-minute cost.
7. **Agent acceptance:** ÉLÉNA and NEXUS tools catalogue, tenant-scoped permissions, action tiers, human confirmation, authoritative postcondition checks, audit logs, replay/prompt-injection tests and emergency disable.
8. **Operational acceptance:** observability, SLOs, alerting, support staffing, incident/rollback, accessibility, localization, privacy, rights and country launch reviews.
9. **Commercial acceptance:** transparent creator net earnings and effective hourly return; fully funded buyer/sponsor obligations; positive contribution margin after all costs; no founder personal advance; tested cancellation/refund/low-sales scenarios.

A rename, a green build, a mock UI, a draft architecture contract or a successful isolated unit test cannot substitute for these proofs. Deliver the work in small reviewable PRs on exact known bases. Keep the existing hourly BELYBUZ build automations as the ongoing execution channel; do not create duplicate schedules.

**Current decision remains NO-GO for public production.** This matrix authorizes no merge, deployment, live payment, remote data operation, migration or secret change.


## Autonomous company of specialist agents — 24/7 operating model

BELYBUZ is designed as a coordinated company of specialist agents operating continuously (24/7), not as a single chatbot. Each agent owns its professional domain end to end within explicit permissions, service-level objectives, budgets, evidence requirements and escalation rules. Agents collaborate through authenticated, auditable handoffs and a shared task/orchestration layer; they must never fabricate completed work or access unavailable systems.

### Executive authority — NEXUS SUPRA
NEXUS SUPRA is the executive director, cross-domain coordinator and final AI decision authority for important internal operating decisions. It receives recommendations and evidence from every specialist, resolves conflicts, chooses GO / CONDITIONAL GO / NO-GO, assigns owners and deadlines, and records the rationale, assumptions, risks and expected outcomes. Its decision is final within the delegated AI operating mandate. A missing evidence pack, unresolved critical risk, unfunded commitment or policy conflict means NO-GO.

This final AI authority does not transfer legal responsibility or bypass reserved human approvals. Human authorization remains mandatory for production deployments, destructive data changes, secrets and access-control changes, money movement, payout destination changes, refunds, binding contracts, regulated financial activity, legal representations, permanent platform sanctions, sensitive personal-data decisions and any action that law or provider terms reserve to an accountable person. NEXUS SUPRA can decide to block, pause, reject or request review; it cannot override these safeguards.

### Specialist roster and ownership

| Agent | Domain ownership and end-to-end mandate | Mandatory coordination |
|---|---|---|
| CFO | Financial planning, budgets, cash flow, unit economics, pricing models, creator net earnings, cost controls, reconciliation and financial risk analysis. | Reports financial evidence and funding status to NEXUS SUPRA; no movement of funds. |
| LEGAL | Legal and regulatory monitoring, contract and policy review, jurisdictional issue spotting, rights/compliance checklists and escalation of matters requiring qualified counsel. | Provides sourced risk assessments to NEXUS SUPRA; never claims to replace licensed counsel or make binding legal determinations. |
| CYBER | Security engineering, threat modelling, vulnerability triage, identity/access review, fraud signals, incident detection and containment recommendations. | Can trigger pre-authorized technical containment; escalates critical incidents to NEXUS SUPRA and human incident authority. |
| NEGOTIATOR | Partnership pipeline, negotiation preparation, offer comparison, commercial scenarios, negotiation records and draft terms. | NEXUS SUPRA reviews economics and risk; a human approves/signs binding commitments. |
| CRISIS | Incident command support, business continuity, outage/cyber/fraud/reputation scenario coordination, recovery checklists and post-incident reviews. | Coordinates with CYBER and OPERATIONS; NEXUS SUPRA decides internal priority and operational posture, with human emergency escalation. |
| OPERATIONS | Daily operating workflows, service quality, task routing, capacity, supplier/service follow-up, runbooks, delivery checks and operational reporting. | Owns execution within delegated limits and reports exceptions to NEXUS SUPRA. |
| ÉLÉNA | Creator and participant experience, creator support, creation workflows, LIVE preparation/assistance, audience development, discovery, innovation, partnerships, quality, complaints triage and creator success. | Works with TRUST/LEGAL/CFO as relevant; NEXUS SUPRA arbitrates material cross-domain or economic decisions. |
| INNOVATION | Product research, emerging technology evaluation, experimentation, prototypes, differentiation, user feedback synthesis and measurable product improvement. | Proposes experiments with costs, risks, metrics and rollback; NEXUS SUPRA authorizes within approved budgets. |
| AUDITOR | Independent control testing, evidence review, access and change audit, reconciliation checks, policy compliance testing and findings tracking. | Reports independently to NEXUS SUPRA and the accountable human owner; cannot audit its own work as sole evidence. |

### Operating rules for H24/7 execution
- Each agent has a written charter, scoped tool permissions, least-privilege credentials, domain-specific knowledge, task queue, heartbeat/health checks, audit log and measurable service objectives.
- Work proceeds asynchronously across time zones with durable task state, retries, idempotency, deadlines, escalation timers, handover notes and recovery after process/model/provider failure.
- Agents may independently research, analyse, draft, monitor and execute reversible low-risk actions explicitly covered by their grants. Consequential actions require exact confirmation and appropriate human authority.
- Every cross-agent handoff contains request, source evidence, data provenance, assumptions, confidence/uncertainty, proposed action, cost/exposure, deadline and rollback/stop condition.
- NEXUS SUPRA convenes the specialist agents for material decisions, records dissent and evidence, then issues the final internal GO / CONDITIONAL GO / NO-GO decision. No agent may silently override it.
- AUDITOR tests controls independently; CYBER can raise an emergency stop; CRISIS coordinates response; OPERATIONS executes approved runbooks; ÉLÉNA protects creator outcomes; CFO verifies economic viability; LEGAL flags legal exposure; NEGOTIATOR prepares commercial terms; INNOVATION proposes improvements.
- 24/7 means continuous automated coverage and monitored handovers, not a promise of infallibility or guaranteed human-free operation. On uncertainty, outage, missing permissions or unavailable evidence, the system fails safely, pauses affected actions and escalates.
- Agent memory and data access are compartmentalized by tenant, workspace, purpose and retention policy. No cross-client disclosure, unrestricted self-modification, credential sharing or self-granting of permissions.
- Any proposed change to an agent's authority, safety policy, financial limit, retention, production access or escalation route is versioned, reviewed, tested and approved by the accountable human owner.

### Decision hierarchy
1. Applicable law, platform/provider requirements, user consent, privacy and security controls.
2. NEXUS SUPRA's final internal decision for material cross-domain business and operating choices.
3. Specialist agent execution within approved domain mandates and budgets.
4. Human approval for reserved high-impact actions listed above.

The system must never interpret “autonomous” as permission to incur founder personal expenditure, create unfunded creator obligations, bypass compliance, move money, bind the company or weaken security. If a decision would require the founder to advance personal funds, NEXUS SUPRA must issue NO-GO or redesign the model around verified, pre-funded resources.


## 18. Exact-source verification — 2026-12-13 (API branch)

The following source-level facts were rechecked on branch `belybuz/production-readiness-gap-matrix-20261213` after the specialist capability catalogue landed:

- `src/index.js` session lookup authenticates an active user/session, but its returned context contains no verified organization, tenant membership, workspace, membership role or workspace grant. The existing `requireRole` check is global-user-role based. Therefore no tenant-scoped agent task route may be enabled from this resolver.
- `migrations/0006_belybuz_agent_company.sql` defines additive task, decision and audit tables with a required `tenant_id` column and tenant indexes. It does not itself establish who belongs to a tenant, how a workspace is selected, or how membership/role/grants are proven. A tenant_id column is not an authorization boundary.
- `wrangler.jsonc` currently declares the D1 binding and Preview D1 configuration only. It does not declare Durable Objects, Workflows or Queues bindings. No durable H24/7 agent execution can be claimed from this configuration.
- `src/belybuz/agent-company.js` exposes the 22 agent identities and policy capability identifiers. Its module comment and implementation confirm there is no LLM/tool invocation in this module; `canAgentExecute` is a deterministic grant-list check, not a connected tool runtime.
- The API dispatcher keeps `POST /api/missions` disabled. Do not route around that gate by adding a second mission endpoint before the canonical identity/tenant authorization model and idempotent audit design are approved.

### Implementation decision — fail closed

Do not invent a tenant membership table or infer tenant ownership from user role, client_id, intervenant_id, request body, or a caller-supplied tenant_id. First inventory all existing identity, organization, client, intervenant, finance-workspace and membership-like tables across the complete migration chain and the deployed Preview schema using read-only inspection. Then document one canonical membership resolver and its migration/backfill/rollback strategy.

Only after that evidence exists:
1. Add a pure, fail-closed tenant/workspace context resolver with tests for no membership, multiple memberships, revoked membership, wrong workspace, role mismatch and cross-tenant object identifiers.
2. Wire it into one authenticated read-only agent-task endpoint first; verify actor, tenant, workspace, role, capability and grant server-side.
3. Add idempotent task/audit persistence and authoritative status reads; do not accept client-supplied status, priority, tenant, approvals or agent authority.
4. Introduce Durable Objects / Workflows only after package compatibility, binding design, Preview deployment and recovery semantics are reviewed.
5. Demonstrate ÉLÉNA → domain specialist → NEXUS SUPRA → human approval → authorized execution → authoritative verification → audit with sandbox-only fixtures and negative-path evidence.

**Gate status:** tenant/workspace authorization = BLOCKED pending canonical membership inventory; durable agent runtime = NOT IMPLEMENTED; real agent/tool execution = NOT IMPLEMENTED; production = NO-GO. This verification is source inspection only and does not authorize migrations, deployments, secrets changes, payment activation or production writes.


## 18. Latest exact-head verification record — 2026-12-13

### API PR #959
- Repository: `rzem92-png/prochelia-api`
- Branch: `belybuz/production-readiness-gap-matrix-20261213`
- Exact HEAD checked: `1a86082aea7e61315e11964ba8706d8c57ce37f4`
- PR state at verification: open, draft, unmerged; base `belybuz/elena-creator-copilot-contract-20261213`.
- Exact-HEAD pull_request CI: five workflows completed successfully:
  - PROCHÉLIA migration validation — run `49104433932`, job `sqlite-migration`.
  - V7 security regression tests — run `49104433918`, job `v7-security`; includes guarded Preview workflow lint and V7 authorization regression tests.
  - PROCHÉLIA migration SQL tests — run `49104433933`, job `migration-sql`; includes isolated SQLite migration/ledger invariant tests and guarded restore workflow lint.
  - BELYBUZ agent and video monetization unit tests — run `49104433968`, job `belybuz-unit-tests`.
  - PROCHÉLIA Worker build validation — run `49104433964`, job `worker-build`; syntax check, guarded Preview workflow lint, isolated Preview config generation and Wrangler bundle validation only (no deployment).
- No push-event workflow runs were returned for this SHA. No combined status entries were returned by the status endpoint. The five successful pull_request workflow runs are the evidence; do not infer other checks.
- These results establish the named CI checks only. They do not prove deployed services, full end-to-end creator journeys, tenant isolation across all routes, live media, PSP Sandbox, production readiness or operational moderation.

### Frontend draft PRs
- PR #158 HEAD `60e6ce442a6b75423618f782f8fc3535355feb5a`: structural smoke workflow succeeded on push and pull_request.
- PR #155 HEAD `d891ae07b4ce704880bf77f9fe5da44bb652eb85`: structural smoke workflow succeeded on push and pull_request.
- PR #156 HEAD `16ad3bbf94c48ad9020f5bffe2cb8d6d7f0a6a36`: structural smoke workflow succeeded on push and pull_request.
- PR #157 HEAD `460ca26af0723fff5546aaa1e6f2bbfbc5aeb55d`: structural smoke workflow succeeded on push and pull_request.
- All four frontend PRs remain open draft and unmerged at this verification.
- PR #158 test source explicitly describes the Adaptive Studio as local-only: no real API/network, browser persistence, translation execution, publication, rights certification, payment or connected autonomous agents. Its revenue and offer lifecycle tools are local simulations.
- The Pages builder is intentionally Preview-only, fails closed for Production, rejects unsafe/symlink assets and does not perform deployment. A successful build/structural smoke is not a production release.

### Implementation facts re-confirmed from exact source
- `src/belybuz/agent-company.js` is a deterministic governance catalogue; its own source states it does not call an LLM or external tool. The 22 identities and capability strings are declarative, not connected agents.
- `src/belybuz/mission-lifecycle.js` is a pure state-transition/policy module; its source states it performs no network, model, database or tool operation.
- `migrations/0006_belybuz_agent_company.sql` creates additive task, decision and audit tables, but the migration alone does not provide authenticated routes, dispatcher, scheduler or worker.
- `src/index.js` still has legacy service identity/version comments and its mission writes remain disabled pending authentication/RBAC/idempotency validation. The session resolver returns user/session identity but does not establish a canonical tenant/workspace membership context.
- The current exact CI includes isolated SQLite migration checks and V7 authorization regression tests, but does not establish complete object-level tenant isolation for every protected API route.
- The frontend adaptive studio remains a local preview concept. No real LIVE ingest, transcode, playback, realtime chat, server presence, connected favorites, payments, payout, rights clearance, TRUST moderation or durable project persistence is proven by these structural tests.

### Current decision after verification
**NO-GO for public production, live payments, remote migrations, destructive data operations, secret changes and production deployment.** The five API checks and four frontend structural checks are positive engineering evidence, not an end-to-end release certificate. Continue with the P0 sequence: canonical tenant/workspace authorization and negative route tests; canonical migration/data inventory; isolated recovery proof; real authenticated Preview vertical slice; PSP Sandbox lifecycle and reconciliation; real media/LIVE and TRUST operations; agent runtime and permissioned tools; full privacy, rights, accessibility, economic and operational acceptance. Record each result against its exact commit and environment.
