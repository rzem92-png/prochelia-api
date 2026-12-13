# BELYBUZ — ÉLÉNA Creator Copilot & Economic Strategy Contract

Status: product/architecture contract on an isolated draft branch. This document does not implement a connected AI, moderation service, live media pipeline, financial integration, or production behavior.

## 0. Non-negotiable economic constitution

These rules govern every BELYBUZ product, LIVE, event, creator programme, campaign, partnership, payment flow and AI recommendation.

### A. No founder-funded advances

- The founder must never be required or expected to advance personal money to finance creator activity, event production, prizes, advertising, refunds, payouts, inventory, provider balances or operating shortfalls.
- BELYBUZ must not promise, pay or advance creator/intervenant earnings from uncollected, unverified or unavailable funds.
- Creator payments and prize pools must be funded by verified buyer payments, cleared sponsor/partner funds, or a separately approved and fully funded BELYBUZ budget.
- Preorders, ticket sales and sponsorship commitments must have clear terms, delivery conditions, cancellation/refund treatment and verified funding before obligations are incurred.
- No negative balance, overdraft, hidden credit, founder personal guarantee or automatic recourse to the founder is permitted as a product assumption.
- If funding is insufficient, the offer, campaign, prize or event must not launch; if already open, it must be paused or cancelled under disclosed terms and applicable law.
- Any optional promotional incentive must be capped, budgeted, approved in advance and funded from an identified BELYBUZ marketing allocation or external sponsor funds. It must never become an uncapped advance.

### B. Positive economics before scale

- Every paid feature, campaign and commercial flow must have a documented contribution-margin model before launch.
- Model revenue net of PSP fees, taxes where applicable, refunds, chargebacks, fraud, reserves, creator/intervenant share, rights, delivery, media/AI infrastructure, support and acquisition costs.
- Do not launch or scale a flow whose expected variable economics are structurally negative unless a finite, pre-funded, explicitly approved pilot budget covers the deficit and has a measurable stop condition.
- Set per-feature budgets, usage quotas, exposure limits, stop-loss thresholds and automatic pause conditions. Never rely on the founder's personal funds to absorb overruns.
- Maintain cash-flow forecasts, liquidity buffers and a separation between estimated revenue, collected funds, restricted funds, payable creator balances and platform cash.
- Positive unit economics are a design and release gate, not a guarantee that the whole company can never experience a loss. Fixed costs, market conditions and unexpected events remain real risks.

### C. Intervenant-first competitive compensation

- BELYBUZ's ambition is to make creators and intervenants earn materially better net compensation than they would under comparable offers on competing platforms, while keeping the platform solvent.
- Compare like with like: same audience, geography, category, workload, monetization type, payment timing, fees, taxes, refunds, chargebacks, rights granted and services provided.
- Compare the creator's actual net amount and effective hourly return, not headline gross revenue or an advertised commission rate.
- Publish a transparent breakdown of gross amount, platform fee, PSP fees where passed through, taxes/withholdings where applicable, refunds/reserves and creator net.
- Prefer lower and simpler platform take where the cost model permits; create diversified earning paths so creators do not depend solely on gifts or continuous LIVE hours.
- Do not claim “better than every platform” or promise a superior income without current, documented, comparable evidence. Where BELYBUZ cannot beat a relevant benchmark sustainably, disclose the gap and improve the model rather than invent a guarantee.
- Never improve creator payouts by hiding fees, shifting undisclosed costs, weakening refund protections or creating an unfunded liability.

### D. The decision rule

Before approving any commercial initiative, ÉLÉNA and NEXUS SUPRA must answer:
1. Who pays, when, and are funds actually cleared and available?
2. What obligations are created, and are they fully funded?
3. What is the creator/intervenant's expected net and effective hourly return?
4. What is BELYBUZ's contribution margin after all attributable costs and risk allowances?
5. What happens under low sales, cancellations, refunds, chargebacks, provider outages or cost spikes?
6. Is there any scenario that requires the founder to advance personal funds? If yes, reject or redesign the initiative.
7. Does the offer deliver competitive value without misleading claims or hidden costs?

A missing answer, unverified funding source, unfunded obligation or unacceptable downside means NO-GO.

## 1. Product promise

ÉLÉNA is the creator's contextual operating copilot across every BELYBUZ workspace: LIVE, ARENA, events, music, film, games, learning, business, maker/commerce and custom projects.

ÉLÉNA must understand the creator's declared objective, current workspace profile, enabled tools, permissions, live/session state and relevant creator-authorized data. It should reduce friction, explain options, prepare work, identify risks and help the creator achieve a better experience. It is not a generic chat panel and must not pretend to understand context it cannot access.

The same ÉLÉNA identity follows the creator across the platform, while its available tools and authority adapt to the active workspace and the creator's explicit grants.

## 2. Context and operating loop

For each request, the orchestration layer should:
1. Authenticate the requester and resolve the active tenant, workspace, role and resource scope server-side.
2. Identify the workspace profile, objective, current workflow state, enabled modules and available tools.
3. Classify intent, urgency, data sensitivity, risk and whether the request is advisory, reversible or consequential.
4. Ask a concise clarification only when a missing fact changes the action or its safety.
5. Produce a plan with expected outcome, required tools, cost/latency implications and permission checks.
6. Execute only allowlisted, scoped actions for which the actor has authority; otherwise prepare a preview and request approval.
7. Verify the result from authoritative system state, not from the model's claim that it acted.
8. Explain what changed, what did not, any remaining blocker and how to undo/revoke where possible.
9. Record a minimal audit receipt with actor, scope, capability, action, result, model/policy version and approval reference.

Requests from creators must not be silently reinterpreted as permission to access unrelated workspaces, contacts, private messages, financial accounts or other tenants.

## 3. Creator tool coverage

ÉLÉNA should be able to guide and, when implemented and authorized, operate the creator's enabled tools in these domains:

- LIVE production: session preparation, run-of-show, scene/segment checklist, guest roles, stage permissions, audience interaction, accessibility, incident handling and post-live recap.
- Co-creation: invite preparation, consent-aware guest workflow, role assignment, collaboration terms preview and follow-up tasks.
- ARENA: challenge format, skill criteria, team/season planning, transparent scoring rules, schedule, anti-cheat checks and appeals.
- Events: programme, speakers/artists, ticket tiers, capacity, schedule, cancellation information and sponsor deliverables.
- Media creation: scripts, storyboards, shot lists, editing plans, chapters, captions, metadata, thumbnails briefs and rights checklists.
- Music/film/games: asset inventory, contributor credits, licence scope, release checklists and distribution readiness.
- Learning: course outline, cohort plan, lesson materials, accessibility and learner progress summaries.
- Business/maker: catalogue, product descriptions, quote drafts, bookings, preorder plans, customer support drafts and fulfilment status.
- Community/trust: creator-configured rules, spam/abuse triage, comment controls, guest protection, reports and appeals.
- Growth: audience research, discoverability, partnership proposals, campaign planning, experiments and measured performance reviews.
- Analytics: explainable summaries of authorized metrics, trends, retention, conversion and creator workload.

The module catalogue is authoritative. ÉLÉNA may recommend a missing tool and prepare a bounded feature request, but cannot claim the tool exists or enable it by inventing a capability.

## 4. LIVE copilot and moderation

### Creator commands

Text and voice command examples:
- “ÉLÉNA, prépare mon LIVE cuisine et vérifie ma liste.”
- “Masque les commentaires insultants pendant ce LIVE.”
- “Mets cet utilisateur en sourdine pour cette session.”
- “Empêche les demandes de monter sur scène pendant cinq minutes.”
- “Prépare une invitation pour mon co-animateur.”
- “Fais-moi le bilan de l'audience et des ventes après le LIVE.”

Voice commands must be bound to an authenticated host or explicitly authorized operator session. Audience audio, replayed audio and guest speech must never be treated as host instructions. Voice recognition alone is not sufficient authentication; provide a secure text/control fallback.

### Moderation authority

Creator-level actions are scoped to that creator's LIVE or spaces:
- hide/quarantine a likely abusive comment;
- rate-limit or mute a participant temporarily;
- block a participant from the current LIVE;
- add/remove a creator-managed personal block entry;
- prepare a report for platform Trust review.

A personal block must never silently become a platform-wide ban. Permanent account sanctions, cross-platform restrictions, legal conclusions and high-impact decisions require the platform's authorized human process.

### Accuracy and appeal

Moderation must use context. Quoted insults, counterspeech, consensual banter, criticism, reclaimed language and multilingual ambiguity must not be treated as automatically equivalent to abuse. For uncertain cases, prefer temporary hide/quarantine and review over irreversible deletion or punishment. Keep a creator-visible action history, reason category, undo path where feasible, and an appeal route. Do not promise perfect detection.

### Guest protection

Guests retain the ability to mute, leave immediately, block unwanted contact and report abuse. Host controls cannot remove these protections. Invitations expire, can be revoked and require explicit acceptance before audio/video stage permissions are granted.

## 5. ÉLÉNA + NEXUS SUPRA: distinct responsibilities

ÉLÉNA owns creator experience, creation assistance, audience strategy, quality, partnerships, discoverability and product improvement.

NEXUS SUPRA owns financial modelling, unit economics, cost controls, risk analysis, reconciliation oversight and executive governance.

ÉLÉNA may request a bounded financial analysis from NEXUS using only authorized data. NEXUS returns assumptions, calculations, uncertainty, missing data and recommendations. ÉLÉNA presents the result in creator language. Neither agent can move money, change payout destinations, issue refunds, sign/accept binding terms, make regulated investment promises or override human approvals.

## 6. Financial strategy — creator and platform

Every meaningful creator recommendation should distinguish:
- gross sales / gross receipts;
- PSP and payment costs;
- refunds, chargebacks and reserves;
- taxes and statutory obligations where applicable;
- production, fulfilment, rights and collaborator costs;
- platform fees and any disclosed service charges;
- creator net estimate and settlement eligibility.

Never label an estimate as cash received, payable balance or guaranteed income. Use integer minor units and currency codes in authoritative financial systems. Estimates must show assumptions, time period, source and confidence.

### Creator economics

ÉLÉNA should help creators choose a sustainable mix rather than depend on gifts or continuous streaming:
- ticketed LIVE and events;
- memberships and subscriptions;
- replay and catalogue sales;
- courses, workshops and paid access;
- digital assets, sound packs and licences;
- preorders and custom commissions;
- brand sponsorships and services;
- physical/digital products and collaborations.

Recommendations should consider creator workload, audience willingness to pay, conversion uncertainty, refund exposure, production cost and rights. Offer a low-cost path and a no-spend alternative where possible. Do not pressure creators to buy promotion or stream longer.

### BELYBUZ economics and cost discipline

NEXUS SUPRA should maintain a transparent cost model covering:
- media ingest, transcoding, storage, CDN egress and replay;
- realtime signaling, chat, presence and notifications;
- AI inference, speech transcription, translation and moderation;
- payment-provider fees, fraud, disputes, refunds and support;
- observability, security, backups, data residency and compliance;
- customer acquisition, creator support and partner operations.

For each feature or campaign, estimate cost per active creator, LIVE-minute, concurrent viewer-hour, transaction and retained user. Show base, low and stress scenarios; identify the variables that dominate cost; set budgets, quotas and stop-loss thresholds. Do not subsidize activity without a capped, approved budget and measurable objective.

### Pricing and margin governance

Platform pricing must be versioned and disclosed before purchase. NEXUS may model take-rate alternatives, fixed/variable fees, free tiers, usage limits and sponsor-funded incentives, but cannot silently change prices or terms. No creator payout may be promised until funds are verified and eligibility, reserves, refunds, disputes, taxes and reconciliation controls are satisfied.

No lending, investment, profit-sharing pool or financial return promise is implied by creator funding tools. Any regulated model requires separate legal analysis and authorization.

## 7. Permission model and approval tiers

- Tier 0 — explain/read: answer using public or explicitly authorized data.
- Tier 1 — prepare: draft content, plans, settings or moderation recommendations without changing external state.
- Tier 2 — reversible scoped action: execute only after explicit user opt-in and a server-side permission check; log and provide undo where feasible.
- Tier 3 — consequential action: require a specific confirmation showing target, scope, amount/content, consequences and expiry.
- Tier 4 — reserved human/platform authority: permanent sanctions, financial transfers/refunds/payout changes, legal commitments, regulated activity, access to highly sensitive data, production deployment and policy overrides.

A confirmation is bound to the exact action, amount, target, version and expiry. It cannot be reused for a different action. Audience members cannot issue creator commands. Agent output is untrusted input to tools and must pass deterministic validation.

## 8. Privacy, security and resilience

- Tenant and workspace isolation is enforced server-side on every read and write.
- Least privilege and per-tool capability grants; no ambient access to all creator data.
- Minimize voice, video, transcript and behavioral data; purpose-limit retention and provide deletion/withdrawal paths where applicable.
- No voice likeness synthesis without explicit informed and revocable consent.
- Protect command channel against replay, prompt injection, spoofing, cross-tenant references and malicious media.
- Apply bounded inputs/outputs, rate limits, idempotency, audit trails and emergency disable.
- Separate model suggestions from deterministic business rules and financial calculations.
- Degrade safely when AI, network, translation, media or provider services are unavailable; creator retains manual controls.
- No claim of uninterrupted 24/7 service, perfect moderation, perfect translation or zero risk.

## 9. Product quality and learning loop

ÉLÉNA may propose improvements from consented feedback and privacy-preserving aggregate signals. Each proposal includes user problem, evidence, expected benefit, affected profiles, cost, risk, success metric and rollback condition. NEXUS reviews financial and operational exposure. Product/security owners approve prototypes and releases. A single creator request is not permission to change platform-wide behavior.

## 10. Acceptance gates before implementation

1. Capability catalogue and tool registry match actual deployed services.
2. Authenticated host/operator identity and tenant scope are proven.
3. Negative authorization tests cover cross-tenant and role escalation attempts.
4. Voice/text command provenance and replay/spoof resistance are tested.
5. Moderation tests cover context, multilingual content, false positives, appeals and reversibility.
6. Guest consent, stage access, leave and report flows are tested end to end.
7. Creator financial calculations reconcile against deterministic test fixtures.
8. Platform unit-cost dashboards, quotas, budget alarms and kill switches exist.
9. Privacy/retention, rights, minors, accessibility and cross-border reviews are complete.
10. Load, abuse, outage, recovery and end-to-end Preview tests pass on the exact commit.
11. Human owners approve each release tier; production requires a separate explicit release gate.

## 11. Current implementation boundary

This contract is a design baseline, not a feature-completion claim. Existing LIVE Studio and adaptive studio work contain local prototypes. The available evidence does not establish a connected ÉLÉNA copilot across all tools, live voice command execution, production moderation, creator financial intelligence or platform cost optimization. Build these capabilities incrementally behind tested permissions and service contracts. Keep production NO-GO until the release gates and previously recorded infrastructure/security blockers are closed.
