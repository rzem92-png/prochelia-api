# BELYBUZ creator journey — end-to-end blueprint v1

Status: product/UX contract only. This is not a release commitment or implementation.

## 1. Entry and catalogue
- The creator chooses a goal or searches by plain language; categories and filters are bounded and accessible.
- Only explicitly public, available, evidence-backed tools may appear in the public catalogue.
- A card shows: capability, who it helps, input/output, eligibility, price/cost model, limits, privacy summary, last verified release, and support route.
- Search is not a ranking auction. Paid placement, if ever permitted, must be labelled and cannot override safety, eligibility or quality.
- No empty-state dark patterns: explain why there is no match and offer a request path without implying that submission guarantees development.

## 2. Request intake
- Accept bounded text or consented voice transcription; do not require unnecessary personal or sensitive information.
- Ask only for context needed to understand the creator's outcome, constraints and available time.
- Unknown fields, client-set priority/status/actor/tenant, executable instructions and arbitrary attachments are rejected or separately reviewed.
- Owner and tenant scope come from verified server context; user sees a clear preview before submission.
- Idempotency prevents duplicate submissions on retries; same key/different content produces an explicit correction path.
- Confirmation displays request ID, submitted summary, reuse consent, expected next step (not a promised date), and withdrawal/edit controls while state permits.

## 3. ORBIT assessment
- ORBIT searches the validated master catalogue first; existing public available tools are preferred over new development.
- If an existing tool fits, return a safe card, explain fit/limitations and route the creator to it. Do not execute it automatically.
- If several tools fit, suggest a bounded workflow with prerequisites, estimated effort, cost, data handling and risks; creator must approve each action.
- If no public tool fits, ORBIT identifies related specs internally without leaking internal names, plans, prompts or security details to creators.
- Ask one clarification at a time when needed. Never collect credentials, payment details, medical records or other sensitive data in free text.

## 4. Gap-to-tool pipeline
Candidate gap -> product specification -> reviewer decision -> sandbox prototype -> automated tests -> security/privacy/accessibility/cost review -> controlled preview -> release review -> available.
- Each stage has a named responsible role, scoped permissions, evidence, budget ceiling and rollback/stop condition.
- Autonomous agents may draft specs or code in isolated sandbox branches only; they cannot bypass approval, publish, spend, access production data or deploy.
- A prototype is not described as available. Preview access is opt-in and limited, with clear data and risk notices.
- Release is blocked unless all evidence gates are explicitly satisfied and recorded.

## 5. Creator-facing timeline
- Each update is a safe, human-readable projection of the append-only internal event history.
- Show only status, dates, creator-safe message, required action, and a progress explanation.
- Keep internal security findings, agent identities, prompts, raw logs, tenant metadata and private evidence out of the creator view.
- Notifications are opt-in, configurable, non-spammy and deduplicated; each notification links to an authenticated request view.
- Creator edits and withdrawal are allowed only before the defined freeze/build stages; explain the boundary before it is reached.

## 6. Opportunity engine and ORBIT
- Opportunities are matched to creator-selected interests, capabilities, availability and eligibility; do not infer sensitive traits.
- Every opportunity displays eligibility rules, deadlines, time/effort estimate, costs, risks, compensation/reward details, and net estimate where calculable.
- Never guarantee income, viral reach, jobs, awards or success. Estimates are labelled with assumptions and uncertainty.
- Do not pressure creators into unpaid work, spending, constant posting or engagement loops.
- Users can dismiss, mute categories, pause recommendations and request data deletion.

## 7. Monetization trust contract
- Before any paid action: total price, platform fee, third-party fees, taxes if known, refund/chargeback terms, and expected net are visible.
- No hidden subscriptions, surprise renewals, paid boosts disguised as organic reach, pay-to-win ranking, or manipulative scarcity.
- Rewards, gifts, challenges and brand campaigns must show rules, eligibility, payout conditions, limits, dispute process and age restrictions before participation.
- Minors receive age-appropriate experiences, no targeted monetization pressure, no private adult contact, and no financial participation where prohibited.
- All money-moving actions require independent authorization, provider controls, reconciliation, ledger integrity, fraud/risk gates and a verified end-to-end test before launch.

## 8. Accessibility, localization and support
- Keyboard and screen-reader access; captions/transcripts; clear focus and errors; readable contrast; reduced motion.
- Plain language, French-first with localization-ready content and units/currency/locale formatting.
- Every tool/request/opportunity has a help route and accessible report/dispute path.
- Support staff access is purpose-limited, tenant-scoped, audited and never grants global access by default.

## 9. Metrics without manipulation
Measure successful outcomes, creator time saved, request quality, tool reliability, accessibility, safety incidents, support resolution, costs and creator net value.
- Do not optimize solely for watch time, posting frequency, clicks, streaks, or spend.
- Use cohort and opt-in feedback carefully; minimize data, set retention, and avoid sensitive profiling.
- Publish clear methodology for creator-facing estimates and marketplace fairness.

## 10. Release gates
Before the first public journey: verified identity/session and tenant boundaries; server-backed storage; atomic request/idempotency and event timeline; abuse/rate-limit; privacy/legal review; accessibility review; secure notification and support flows; cost/risk controls; rollback; incident response; end-to-end tests across creator and operator roles.

## Non-goals
No frontend, API, database, payments, AI calls, notification, build, deployment or production change is included by this blueprint.