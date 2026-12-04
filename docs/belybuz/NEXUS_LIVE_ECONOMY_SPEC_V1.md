# BELYBUZ — Nexus Live Economy (Product & Safety Specification v1)

**Status:** Draft specification only — not implemented, not approved for release.  
**Baseline:** `main` at `6e43fbe35424ea249ae1057303844cbd73bed16d`.  
**Decision rule:** no production payment, creator payout, public launch, or financial promise until the relevant legal, product, security, accounting, and end-to-end gates pass.

## 1. Product north star

BELYBUZ must not be a TikTok clone. It should let ordinary people—not only established influencers—host meaningful live sessions and receive transparent, fair value for their time, skills, creativity, community work, or causes they support.

The product must balance four interests: viewers, live hosts/intervenants, verified partners or causes, and BELYBUZ. Growth must not depend on manipulative spending, fake engagement, undisclosed fees, or guaranteed-income claims.

## 2. Distinctive gift concepts (proposed; not yet released)

The names below are product concepts, not claims that a feature already exists.

| Concept | Intended meaning | Required safeguards |
|---|---|---|
| TIME | A viewer recognises the host's time and effort | Fixed, disclosed price; no implied hourly wage |
| EXPERIENCE | Support for a skill, demonstration, lesson, or shared experience | Clear deliverable boundaries; no off-platform coercion |
| GIFT CIRCLE | Several viewers pool contributions for one host or goal | Explicit opt-in, visible target, contribution and refund rules |
| IMPACT | Support for a verified association or public-interest cause | Beneficiary verification, restricted-use evidence, receipts and audit |
| RELAY | A viewer allocates a gift across multiple eligible beneficiaries | Allocation shown before payment; recipient consent and payout eligibility |
| DREAM | Funding for a host's disclosed project | Goal, budget, milestones, cancellation and refund policy |
| DESIGNER | Creator-designed digital gifts or collectible expressions | IP/licence rules, moderation, no misleading scarcity |
| PRESENCE | A low-cost or non-monetary expression of attendance or appreciation | Must not create a pay-to-be-seen ranking |

Every gift must have a stable catalogue ID, version, currency, gross price, tax treatment, platform fee, payment processing fee treatment, net allocation formula, eligible recipient types, refund/cancellation policy, and evidence of approval. Catalogue changes must be versioned and auditable.

## 3. Transparent creator earnings

Before confirmation, the viewer sees: total charged, applicable tax, platform fee, payment fee treatment, amount allocated to each beneficiary, payout conditions, and refund/chargeback limitations.

The host sees: gross support, deductions, pending balance, eligible balance, paid balance, reversals, payout status, and a downloadable statement. Pending funds must never be represented as withdrawable.

No earnings guarantee, hourly-income promise, or fabricated estimate. Estimates must be labelled estimates and disclose their assumptions. The platform must not obscure fees or change a gift's net allocation after purchase.

## 4. Optional View Pool (separate from gifts)

A future View Pool may allocate a pre-funded budget to eligible live hosts based on authentic, policy-compliant engagement. It is not a launch dependency and must remain disabled until a separate approval.

Minimum conditions:
- a published formula, budget ceiling, eligibility rules, exclusions, appeal path, and calculation period;
- only validated, non-duplicated, non-automated engagement;
- anomaly detection with human review for adverse decisions;
- no purchase requirement, no pay-to-rank mechanism, no reward for harmful or deceptive content;
- independent reconciliation of budget, accruals, reversals, and payouts;
- a hard kill switch and a zero-budget default.

View counts alone must not trigger money movement. All accruals require deterministic server-side eligibility and an immutable evidence trail.

## 5. Live experience and safety

Proposed host tools: low-latency live setup, captions, translation, stream health feedback, accessibility controls, audience interaction controls, creator dashboard, and post-live recap.

Moderation must address threats, targeted harassment, doxxing, spam, raids, impersonation, scams, and illegal content. It must preserve legitimate criticism and appeal rights. Automated moderation should be explainable, confidence-aware, reversible where appropriate, and subject to human escalation for high-impact decisions.

Minor safety, age-appropriate defaults, privacy, consent, reporting, blocking, moderator roles, evidence retention, and emergency escalation are release requirements—not optional enhancements.

## 6. Financial and security architecture gates

No client-side balance is authoritative. All money movement is server-owned and tenant-scoped.

Required controls:
1. Append-only double-entry ledger with balanced postings, immutable event IDs, currency precision, and reconciliation.
2. Idempotency bound to tenant, actor, business event, amount, currency, and payload fingerprint.
3. Atomic state transition and ledger posting; no partial gift settlement.
4. PSP webhook verification: raw-body signature, timestamp window, constant-time comparison, replay protection, stable provider event ID, durable inbox/outbox, retry, dead-letter handling, and receiver idempotency.
5. Separate states for authorised, captured, pending, available, paid, reversed, disputed, refunded, and failed amounts.
6. Payout eligibility based on verified PSP onboarding, KYC/AML requirements where applicable, sanctions checks, risk holds, and jurisdictional policy.
7. Strict tenant/host/beneficiary scoping on every read and write; no cross-tenant identifier trust.
8. Least privilege, step-up authentication for sensitive actions, audit trails with redaction, rate limits, abuse detection, and incident kill switches.
9. Encryption in transit and at rest, key custody and rotation, retention controls, deletion/hold workflows, and data minimisation.
10. No direct production financial writes from an AI agent. Nexus Supra may analyse and propose; server policy and authorised humans decide and execute.

## 7. Nexus Supra governance

Nexus Supra is an executive assistant/orchestrator, not an unrestricted root principal, accountant of record, payment approver, or autonomous production operator.

Its permitted workflow:
- read approved, tenant-scoped evidence;
- identify gaps, anomalies, and risks;
- produce implementation proposals, tests, and review reports;
- request bounded actions through a server-side tool registry;
- bind every approval to an exact action payload and expiry;
- record who requested, approved, executed, and reviewed each action.

High-impact financial, privacy, security, legal, deployment, and destructive actions require explicit human approval and server-side policy enforcement. The model must never choose arbitrary shell commands, SQL, URLs, credentials, or bypass paths. Prompt injection, data exfiltration, cross-tenant retrieval, tool confusion, and privilege escalation must be tested adversarially.

A CI workflow named Nexus Supra validation is evidence only of that workflow's checks; it is not evidence that a live Nexus Supra agent executed or approved work.

## 8. Legal, privacy, and accounting review

Before launch, obtain documented jurisdiction-by-jurisdiction review covering payment services and PSP roles, consumer disclosures, tax/VAT, creator status and contracts, refunds and chargebacks, fundraising/charity solicitation, KYC/AML and sanctions where applicable, minors, DSA/platform duties, GDPR, IP rights, accessibility, and accounting treatment.

Do not hold, pool, transmit, or promise user funds in a way that changes BELYBUZ's regulatory role without legal and PSP approval. A charitable or impact gift must not be described as a tax-deductible donation unless the recipient and structure qualify and the evidence is available.

## 9. Required end-to-end acceptance suite

The feature remains internal until tests prove all of the following:
- viewer can inspect exact price and allocations before payment;
- payment success, timeout, duplicate webhook, out-of-order webhook, retry, and provider outage produce one correct ledger outcome;
- failed, cancelled, refunded, disputed, and charged-back gifts reconcile correctly;
- two viewers contribute to a Gift Circle without lost updates or double counting;
- host sees pending versus withdrawable funds correctly;
- payout is blocked for unverified or ineligible recipients;
- tenant A cannot read, alter, refund, or withdraw tenant B's funds;
- client-supplied beneficiary, amount, fee, status, or payout state is never trusted;
- replay, forged signature, stale timestamp, DNS/egress abuse, rate-limit abuse, and idempotency conflicts fail closed;
- moderation actions are logged, reviewable, appealable, and do not silently suppress legitimate criticism;
- accessibility, mobile, localisation, and load tests pass;
- ledger, PSP settlement, payout and accounting reports reconcile independently.

Tests must include runtime integration against an isolated D1/Worker/PSP sandbox and a simulated failure matrix—not only source-text assertions.

## 10. Release gates and ownership

**Gate A — Discovery:** inventory existing routes, tables, migrations, UI, PSP flows, feature flags, and tests. Label each item implemented, prototype, specification, or absent.

**Gate B — Architecture:** approve ledger model, gift catalogue schema, outbox/inbox design, payout state machine, privacy map, threat model, and legal review.

**Gate C — Sandbox:** implement behind internal feature flags; run isolated D1 and PSP sandbox end-to-end tests, load tests, adversarial tests, and reconciliation.

**Gate D — Independent review:** security, privacy, finance/accounting, legal, accessibility, and product sign-off with named human owners.

**Gate E — Controlled release:** staged rollout, limits, monitoring, rollback, incident playbook, support process, and explicit production authorisation.

Until all gates pass, gifts, View Pool, payouts, and public creator earnings claims remain disabled or clearly marked internal prototype.

## 11. Post-quantum readiness

Do not claim “quantum-proof” or “unbreakable.” Maintain crypto-agility and inventory cryptographic dependencies and data lifetimes. Evaluate standardised algorithms such as ML-KEM (FIPS 203), ML-DSA (FIPS 204), and SLH-DSA (FIPS 205) only through reviewed implementations, interoperability/performance tests, key-management design, and a rollback plan. Measure negotiated TLS protection per network hop; storage encryption alone does not establish end-to-end post-quantum protection.

## 12. Current evidence boundary

The current repository search found a Live Studio catalogue entry marked `prototype` and `internal`, plus creator-tool catalogue and offer-transparency tests. It did not establish that the proposed gift ecosystem, View Pool, live payout workflow, or complete PSP settlement journey is implemented and operational. This document is a product/security specification only; it creates no runtime feature and authorises no deployment or payment activation.


## 13. Baseline audit finding — accounting ledger is not yet a creator payout ledger

A read of `migrations-preview-canonical/0018_consolidated_business_schema.sql` at baseline `6e43fbe35424ea249ae1057303844cbd73bed16d` shows the legacy `accounting_ledger` table has: id, reference_type, reference_id, account_code, direction, amount_cents, currency, label, metadata_json, created_at. That definition alone does not demonstrate tenant ownership, beneficiary scope, balanced journal transactions, immutable append-only enforcement, uniqueness/idempotency for business events, settlement state, or PSP reconciliation.

The same migration defines `notification_outbox` with a generic `payload_json` field and no demonstrated encryption-at-application layer or mission-security delivery consumer. Do not assume it is safe for secret mission codes or financial payout messages without a dedicated data classification, encryption/key-custody, tenant authorization, retry/lease, and retention design.

The source search also found a generic `INSERT INTO accounting_ledger` path that filters supplied fields against discovered columns and inserts a single row. This is not proof of a balanced double-entry transaction or an immutable ledger. Before creator gifts or payouts can use any ledger path, map all writers and readers, identify the actual canonical finance schema, and prove atomic multi-line postings, tenant-scoped ownership, reversal semantics, idempotency, and reconciliation. Do not retrofit the legacy table in place or run a remote migration without a separately reviewed migration plan and approval.

**P0 acceptance:** isolated D1 integration tests must prove a complete gift purchase, host allocation, platform fee, PSP fee treatment, payout hold, payout, refund, chargeback, duplicate/reordered webhook, and cross-tenant denial; every journal transaction balances by currency and cannot be silently edited or deleted. Independent reconciliation must match PSP settlement evidence. Until then, the live gift/payout economy remains specification-only and disabled.

A second compatibility issue is visible in the same baseline: the generic `ACCOUNTING_ENTRY` executor constructs fields including `entry_type`, `debit_cents`, and `credit_cents`, then filters them against the legacy table columns. The legacy table still requires non-null `account_code` and `direction`, which that writer does not supply. The resulting insert can fail at runtime with a NOT NULL constraint. This must be confirmed with an isolated D1 integration test and fixed through a reviewed canonical finance contract—not by silently weakening constraints or adding ad hoc columns.
