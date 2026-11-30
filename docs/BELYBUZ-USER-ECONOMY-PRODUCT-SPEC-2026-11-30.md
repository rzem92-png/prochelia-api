# BELYBUZ — User economy and social experience product specification

**Version:** draft 0.1 — 2026-11-30  
**Parent:** founder vision 29 Nov 2026; issue #528; PR #529.  
**Status:** product requirements only. No production approval, legal conclusion, income guarantee or live payment capability.

## 1. Product intent

BELYBUZ is a social/community platform where people can be followed and appreciated for personality, passion, talent, knowledge, humor, gaming, entertainment, LIVE presence, events or community participation. Professional creator status is not required.

The social experience is available without monetization. Eligible users may opt into supported earning features; users' earnings derive from their own activity and transactions. BELYBUZ's company revenue is separate.

## 2. Personas and permissions

| Persona | Core need | Baseline capabilities | Monetization |
|---|---|---|---|
| Viewer/follower | Discover, follow, enjoy, participate | View permitted public content, follow/unfollow, save, notifications/preferences, report/block | Not required |
| Followed person / host | Build audience/community | Profile, posts, LIVE (when enabled), events, series, challenges, community | Optional, eligibility-gated |
| Monetizing user | Offer/support/community activity transparently | Earnings dashboard, eligible offers, transaction/payout history, refunds/disputes/support | Opt-in only |
| Event/challenge organizer | Create activity with fair rules | Event details, eligibility, rules, safety/moderation, results/appeals | Only lawful, approved models |
| Professional/business | Offer services or sponsorships | Verified profile, listing/campaign, disclosure, contracts, analytics | Contracted platform fees |
| Moderator/safety | Protect community | Queue, reports, policy tools, review, appeals and audit | No financial privilege |
| Minor/vulnerable user | Safe age-appropriate experience | Age-appropriate discovery, privacy and guardian controls as required | Disabled until legal/safety gates validated |

Role and monetization eligibility are separate. No creator badge or professional designation is required for ordinary following or participation.

## 3. Social graph and activity types

Users can independently follow/unfollow:
- profile/person;
- LIVE channel or scheduled LIVE reminder;
- event;
- series/recurring activity;
- challenge;
- community.

Follow actions must be idempotent and reversible. Blocking, muting and reporting take precedence over follow relationships and notifications. Private/restricted content follows authorization, not discovery rank.

### Notification controls
Each category has a separate setting: new content, LIVE start, event reminder, series update, challenge, community activity, membership/transaction status and safety/account alerts. Users can set quiet hours, frequency caps, delivery channel, disable non-essential notifications and unsubscribe. Safety/transactional notifications remain limited to necessary information and respect legal rules.

Acceptance:
- preference changes apply promptly and are auditable;
- no hidden opt-in or bundled consent;
- duplicate events do not duplicate notifications;
- muted/blocked relationships suppress social notifications;
- retries use idempotency and frequency controls;
- notification delivery does not expose private content in lock-screen text.

## 4. Discovery and fairness

Discovery signals may include relevance to user preferences, content quality, safety, freshness, diversity, community context and emerging talent. Popularity/follower count/watch-time cannot be the sole or dominant objective. Paid/sponsored placements are clearly labelled and separated from organic ranking.

Acceptance:
- explainable high-level recommendation factors and user controls;
- sponsored labels visible in all supported surfaces;
- no payment unlocks organic rank or guaranteed reach;
- audit for concentration, feedback loops, new-user exposure and harmful content;
- user can reset/adjust interests and opt out of personalization where required;
- safety, privacy, blocks and age restrictions are hard constraints, not rank features.

## 5. Optional earning features and rules

Potential features, only after feature-specific gates:
1. voluntary one-off support/tips;
2. recurring memberships/supporter tiers;
3. ticketed or paid events/special sessions;
4. challenges/competitions with lawful, transparent rules;
5. marketplace for goods, creations, digital content or services;
6. collaborations/brand opportunities;
7. community projects and eligible platform revenue features.

Each feature requires a separate product/legal/payment/safety acceptance sheet. Not all features are available in every country or to every user.

### Common monetization flow
1. Eligibility screen: age, identity, territory, content/activity, account status, tax/PSP requirements and any restrictions.
2. Opt-in and terms: clear description, fee schedule, currency, gross/net examples, cancellation/refund/dispute rules, payout timing and tax/accounting information.
3. Offer setup: user controls price/terms; server validates caps/eligibility, prohibited content and disclosures.
4. Transaction: server creates immutable quote; amount, currency, recipient, fee version and idempotency are authoritative server-side.
5. Receipt/history: buyer and seller see status, gross, platform fee, provider fee if available, refunds/chargebacks, net and settlement state.
6. Payout: eligibility/holds and provider confirmation; no status claims before provider evidence.
7. Support: accessible complaint, refund/dispute, appeal and account closure paths.

No guaranteed income, deceptive scarcity, fake followers/engagement, emotional pressure, pay-to-win, hidden fees or exploitation. Basic social visibility must not be conditional on spending.

## 6. Age, safety and eligibility

- Minors: monetization disabled by default and remains disabled until qualified legal review, age verification/guardian consent where required, PSP rules, safeguarding and abuse controls are validated per feature and territory.
- Challenges: no unlawful gambling/lottery/prize scheme, deceptive ranking, pay-to-enter/prize mechanics or coercive participation without legal qualification and controls.
- LIVE: reporting, moderation escalation, rate limits, privacy controls, age-sensitive safety, content policy and incident response must be tested before launch.
- Marketplace/services: category-specific professional qualifications, insurance, location, identity and safety gates.
- Collaborations/ads: disclosures, contracts, consent, rights, audience safety and no hidden sponsorship.
- Fraud: suspicious transactions, account takeover, impersonation, fake engagement, refunds/chargebacks and payout abuse; proportional controls and appeal.

## 7. Fees and transparency

Before any transaction, show:
- total buyer price and taxes/fees as applicable;
- user/provider gross amount;
- platform fee and basis/version;
- PSP fees only where known and accurately labelled;
- net amount and payout timing/conditions;
- refund/cancellation/chargeback rules;
- sponsor/ad disclosure and paid-placement effect.

Do not estimate PSP fees as actual settlement cost. If final amounts are unavailable, label estimate and show the source/period.

## 8. BELYBUZ revenue products

Independent company revenue options:
- transparent platform/service fee;
- optional Premium;
- marketplace/service fee;
- business/organizer tools;
- brand partnerships and campaign services;
- clearly identified, privacy-respecting advertising;
- optional professional/technology/AI services.

No revenue feature may bypass safety, privacy, consent or legal restrictions. Premium is optional and cannot buy guaranteed organic visibility or win outcomes.

## 9. MVP and phased scope

### MVP-0: social-only Preview
- Profile/public content, follow/unfollow, basic communities/series/event discovery.
- Notification preference center and quiet hours.
- Reporting/block/mute.
- Fair-discovery test harness and sponsored-label component.
- No monetization, payout or real PSP.

### MVP-1: eligibility sandbox
- Monetization eligibility rules and opt-in UI.
- Fee disclosures and transaction history against fake/sandbox data.
- Test-only ledger and PSP adapter; no live money.
- Support/refund/dispute state simulations.
- Minors excluded from monetization.

### MVP-2: controlled feature pilots
One feature at a time (support, membership, event, marketplace/service), country and activity scoped. Requires legal/PSP/security/privacy review, D1 isolation, reconciliation, fraud, refund and incident tests. Payouts remain disabled until explicitly approved.

### Not in MVP
Guaranteed earnings; paid organic reach; pay-to-win; anonymous payout; custody/escrow without legal qualification; live PSP; minors' monetization; unmoderated LIVE; autonomous legal/financial/sanction decisions; production launch.

## 10. Required data entities (conceptual only)

- `FollowEdge`: actor, target type/id, state, created/updated, unique idempotency.
- `NotificationPreference`: actor, category, channel, quiet hours, frequency, opt-in state.
- `Activity`: type, host, schedule, rules, visibility, age/territory eligibility.
- `MonetizationEligibility`: user, feature, territory, status, reason codes, evidence refs, reviewer, expiry.
- `Offer`: owner, type, terms/version, price/currency, fees, eligibility, disclosure.
- `Quote`: immutable server amount, fee version, currency, recipient, expiry, idempotency.
- `Transaction`: state, provider refs, buyer/seller, quote, gross/net/fees, dispute/refund references.
- `LedgerEntry`: immutable, balanced, tenant/actor/source, currency minor units, idempotency.
- `Payout`: eligible balance, hold/risk state, provider, confirmation and reconciliation.
- `Disclosure`: sponsor/ad/paid placement type, campaign, evidence and UI surface.
- `SafetyCase`: reports, policy, decision/appeal, human reviewer and audit.

Schema design requires privacy/tenant/security review; these names are not migrations.

## 11. Acceptance / metrics

**Safety and trust:** reports per activity, response time, false-positive appeals, refund/dispute rate, impersonation/fraud, blocked-content exposure, minor-safety incidents, disclosure compliance.

**Healthy social experience:** follow conversion, meaningful interactions, notification opt-out/mute, diversity and emerging-talent exposure, user satisfaction, accessibility, content quality. Watch-time is a diagnostic metric, never the only optimization target.

**Economy:** eligible opt-ins, transaction conversion, GMV, platform revenue, user gross/net earnings, fees, refunds/chargebacks, fraud loss, payout reliability, contribution margin and cost per transaction—reported separately and with data provenance.

**Release gates:** feature scope/territory defined; legal review; privacy assessment; server quote/ledger; sandbox E2E; reconciliation; abuse/fraud; accessibility; tenant isolation; observability; restore; rollback; support/appeals; human GO.

Production and live money remain NO-GO.
