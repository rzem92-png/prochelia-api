# BELYBUZ — Adaptive Creator & Business Ecosystem

Status: architecture proposal / not yet implemented as a production API.

This document defines the domain boundaries for evolving BELYBUZ from the existing PROCHÉLIA service-management foundation into a universal creation, event, presentation and commerce ecosystem. It is not evidence that these capabilities are currently live.

## Product invariants

1. One platform, multiple independent activity domains. Game creators, event organizers, filmmakers, musicians, businesses, educators, makers, associations and future user types must not be forced into one workflow.
2. A user starts with an objective. The platform composes a minimal workspace from a versioned module catalogue; users can add or remove modules later.
3. Every commercial action must disclose the seller, buyer-facing price, currency, fees, tax treatment where applicable, refund/cancellation terms and rights granted before confirmation.
4. Creator earnings are calculated from a server-side transaction ledger, not from client-submitted totals or AI-generated estimates.
5. The platform must remain tenant-isolated. Organization, project, creator, collaborator, audience and buyer scopes must be checked server-side on every protected request.
6. AI agents are advisory/orchestrating actors with explicit capabilities. They are never principals that can silently move money, sign contracts, issue refunds, change legal terms, ban users permanently, or deploy code.

## Domain modules

| Domain | Example workspace modules | Core lifecycle |
|---|---|---|
| GAME | concept, prototype, build, playtest, release, add-ons, licence | draft → test → review → release → maintain |
| EVENT | programme, artists, venue, ticketing, access, sponsors, broadcast | draft → on-sale approval → scheduled → live → settled |
| FILM | script, storyboard, cast, production, premiere, replay, distribution | draft → rights-clearance → review → release → licence |
| MUSIC | recording, catalogue, live session, sound packs, rights metadata | draft → rights-check → release → licence |
| BUSINESS | storefront, catalogue, quote, booking, customer communication | draft → verification → published → order lifecycle |
| LEARNING | course, cohort, live class, resources, assessment | draft → content review → enrolment → delivery |
| MAKER | portfolio, custom order, production status, digital/physical goods | draft → listing review → order → fulfilment |
| CUSTOM | user-defined project plan and approved module combination | request → feasibility → proposal → approval |

These are bounded domains sharing identity, access control, media, notifications, search, moderation, billing orchestration and audit infrastructure. They should not become one giant table or one giant route handler.

## Proposed API boundaries

The following are proposed route families, not currently asserted to exist:

- `/api/v1/workspaces`: create/read/update a tenant-scoped workspace and its profile.
- `/api/v1/module-catalog`: read versioned module definitions, compatibility, required permissions and capability flags.
- `/api/v1/workspaces/:id/modules`: request, enable, configure or disable a module subject to authorization and compatibility checks.
- `/api/v1/project-requests`: capture bounded user requests for missing tools, consent and product feedback.
- `/api/v1/events`: event drafts, schedules, capacity and organizer roles.
- `/api/v1/commerce/offers`: seller offers, ticket tiers, digital goods and licence terms.
- `/api/v1/commerce/orders`: order intents, provider checkout references, verified settlement and refund state.
- `/api/v1/creator-ledger`: append-only, reconciled transaction entries and payout eligibility.
- `/api/v1/rights`: creator, collaborator, asset provenance, licence scope, territory, term and permitted uses.
- `/api/v1/trust/cases`: reports, moderation evidence, decisions, appeals and human escalation.
- `/api/v1/agent-runs`: bounded, idempotent agent tasks, approvals, audit receipts and escalation state.

Do not expose a route merely because it appears in this proposal. Each route requires a reviewed contract, authorization policy, tenant-isolation tests, abuse limits, data-retention policy and operational runbook.

## Minimum data model principles

All monetary values are integer minor units with an ISO currency code. Never use floating-point amounts for settlement. A displayed estimate is not a payable balance.

Every tenant-owned record must carry an immutable tenant/organization scope and be queried with that scope. Cross-tenant lookup must fail closed.

Suggested entities, to be normalized only after schema review:

- `workspaces`: tenant_id, owner_id, profile_type, title, status, locale, created_at.
- `workspace_modules`: workspace_id, module_key, module_version, configuration_json, enabled_by, status.
- `module_catalog_versions`: module_key, version, capabilities, permissions, compatibility, lifecycle_state.
- `project_requests`: tenant_id, requester_id, category, bounded_description, consent_state, triage_state.
- `events`: tenant_id, organizer_workspace_id, event_type, schedule, timezone, capacity, publication_state.
- `offers`: seller_id, workspace_id, offer_type, amount_minor, currency, terms_version, rights_scope, status.
- `orders`: buyer_id, seller_id, offer_id, amount_minor, currency, provider_reference, settlement_state, refund_state.
- `ledger_entries`: tenant_id, order_id, account_code, amount_minor, currency, entry_type, idempotency_key, created_at.
- `assets` and `rights_grants`: creator_id, contributor_id, asset_hash, licence_type, territory, duration, allowed_uses, evidence_state.
- `agent_tasks`: tenant_id, requester, agent_role, objective_hash, bounded_payload, capability_set, approval_state, execution_state, audit_receipt.
- `trust_cases`: tenant_id, subject_ref, report_category, evidence_refs, severity, human_review_state, appeal_state.

This is a conceptual inventory, not migration-ready SQL. No D1 migration should be authored from it until the existing canonical migration chain, tenant model and data-retention requirements have been reconciled.

## Commerce and creator-economy controls

Supported commercial models may include ticket sales, subscriptions, digital goods, licences, services, sponsorship contracts, pre-orders and voluntary gifts. Each has a distinct legal and operational treatment; do not model them as a generic "gift" or "donation".

Required controls:

- PSP-hosted or otherwise approved checkout; never store card data.
- Server-verified provider webhooks with signature verification, replay protection and idempotency.
- Append-only double-entry or equivalently reconcilable ledger design.
- Refunds and chargebacks represented as separate state transitions, not destructive edits.
- Creator settlement only from verified funds and after eligibility, reserve, tax and dispute checks.
- Clear gross/net breakdown and platform fee disclosure.
- No investment, lending, profit-sharing or pooled-fund feature without separate regulatory analysis and authorization.
- No fabricated earnings, guaranteed income or misleading simulated balances.

## Event and game-specific safeguards

### Events and concerts
Capacity, ticket tiers, timezone, cancellation, rescheduling, organizer identity, venue/safety obligations, accessibility, artist agreements and refund rules must be explicit. Ticket QR codes must be short-lived or revocable and checked server-side to reduce replay and resale abuse.

### Games and interactive media
Game builds and user uploads require malware scanning, file-size/type limits, sandboxing, content ratings, moderation, versioning and rollback. Multiplayer features need abuse reporting, chat controls and age-appropriate defaults. Distribution rights and third-party asset licences must be checked before sale.

### Film, music and immersive works
Store rights metadata for contributors, performers, voice, music, images, samples and generated assets. A timestamp or hash can support provenance but does not independently prove ownership. Voice likeness and biometric-like processing require explicit consent and purpose limitation.

## ELÉNA and NEXUS SUPRA governance

### ÉLÉNA — product, creator and business development
May: classify requests, recommend workspace modules, draft project plans, analyze aggregate demand, prepare creator guidance, identify quality gaps and propose product experiments.

May not without explicit approved capabilities: publish a product feature, spend funds, commit BELYBUZ to a partner, alter user rights, change a contract, access unrelated tenant data, impose irreversible sanctions or execute financial transactions.

### NEXUS SUPRA — finance, risk and executive control
May: analyze approved financial data, run deterministic scenarios, review pricing assumptions, flag anomalies, assess operational/legal risk, check policy constraints and require escalation.

May not: act as a lawyer/accountant, certify compliance, sign or negotiate binding terms, transfer funds, settle payouts, issue refunds, deploy code or override a human approval gate.

### Escalation protocol
1. The initiating agent records the task scope, tenant, data classification and allowed capabilities.
2. ÉLÉNA delegates finance/risk questions to NEXUS SUPRA using a bounded, minimal payload.
3. NEXUS returns evidence, assumptions, uncertainty, missing expertise and a recommendation.
4. If confidence/evidence is insufficient or risk is high/critical, state `REQUIRES_HUMAN_REVIEW`; do not improvise.
5. Human approval is bound to the exact action, amount, target, version and expiry.
6. The system records an immutable audit receipt; retries must be idempotent.
7. Revocation, cancellation, appeals and emergency stop remain available.

"24/7" means queued, monitored and resumable processing with explicit service limits, not a promise of infallible autonomous operation or guaranteed human-free coverage.

## Multilingual live, media and interactive experience

The language experience must be available as a shared platform capability across live sessions, films, courses, games, conversations and replayed media; it must not be implemented as a one-off creator toggle.

### Session language contract

Each session declares:
- `source_language`: creator-selected language, with optional confidence-scored detection.
- `available_text_tracks`: original captions and approved translated caption tracks.
- `available_audio_tracks`: original audio and generated translated tracks, each with locale and generation status.
- `viewer_language_preference`: per-viewer preference, never a global override of the creator's source.
- `translation_policy`: captions-only, translated audio, or original audio; disabled by default until the creator configures it.
- `consent_receipts`: explicit, revocable consent for any voice transformation or synthetic voice likeness.

### Processing pipeline

1. Capture the original audio/video stream using the authorized media path.
2. Perform speech activity detection and streaming transcription with timestamps and speaker labels where justified.
3. Detect or validate source language; low-confidence detection falls back to creator-selected language.
4. Translate transcript segments while preserving timing, context and safety labels.
5. Deliver captions as independently selectable tracks.
6. Generate translated speech only when the creator has explicitly enabled it and the chosen voice is authorized.
7. Align translated segments to playback; expose original-audio fallback and clear "translation may be inaccurate" affordance.
8. Record operational metrics (latency, dropped segments, confidence and fallback) without retaining raw media longer than the declared purpose and retention period.

### Non-negotiable safeguards

- Never clone, imitate or synthesize a recognizable person's voice without explicit, informed, purpose-specific consent and a revocation path.
- Preserve the original audio track; viewers can switch back at any time.
- Do not silently alter the creator's words. Provide captions and translated output as interpretations, not authoritative originals.
- Treat medical, legal, financial, emergency and safety-critical content as high-risk translation: show uncertainty, avoid invented completions and provide a human-review path where feasible.
- Apply per-tenant access control to recordings, transcripts, translations and voice assets.
- Provide low-bandwidth modes: captions-only, reduced bitrate, delayed translation and transcript replay.
- Protect minors with age-appropriate defaults, moderation and limits on direct contact.
- Set measurable SLOs for first-caption latency, translation lag, segment loss, language coverage and fallback rate before claiming "real-time" support.
- Translation providers, data residency, subprocessors, retention, lawful basis and cross-border transfer controls require separate privacy/legal review.

No claim of perfect or zero-latency translation is permitted. A prototype UI selector does not mean the translation pipeline is connected or operational.

## Evolution Engine

The platform may analyze privacy-preserving aggregate demand signals to propose missing modules. It must not treat a single request as authorization to build or publish a feature.

Lifecycle:
1. Capture consented, bounded feature request.
2. Aggregate and de-duplicate demand with privacy controls.
3. ÉLÉNA drafts a product proposal and measurable user problem.
4. NEXUS reviews cost, financial exposure, abuse, legal and operational risks.
5. Product/security review approves a scoped prototype.
6. Build in an isolated branch and test environment.
7. Run accessibility, tenant isolation, security, performance and abuse tests.
8. Human product owner approves Preview publication.
9. Observe opt-in feedback and rollback signals.
10. Production requires a separate release approval and evidence package.

## Acceptance gates before implementation or release

- Threat model and data-flow diagram reviewed.
- Tenant-isolation tests for every new read/write route.
- RBAC/permission matrix and negative authorization tests.
- Input bounds, output encoding, rate limits and abuse controls.
- Idempotency, webhook signature and replay tests where applicable.
- Currency, rounding, refund, chargeback and reconciliation tests.
- Rights/consent and retention review.
- Human moderation appeal path.
- Accessibility, localization and low-bandwidth tests.
- Observability without leaking sensitive payloads.
- Backup/restore and migration lineage qualified before any remote schema operation.
- Preview end-to-end journey verified on exact commit.
- Separate explicit approval for production release.

## Current implementation boundary

This proposal does not add routes, tables, migrations, payment integrations, autonomous agent tools or production behavior. Existing D1/R2 remote operations remain subject to the current hard-stop and restore qualification work. Keep all new work on isolated feature branches and draft PRs until dependencies and exact-head CI have been reviewed.
