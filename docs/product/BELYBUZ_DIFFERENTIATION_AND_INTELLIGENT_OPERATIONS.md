# BELYBUZ — Product Differentiation & Intelligent Service Operations

Status: product strategy proposal. No production feature enabled and no customer data processed.
Scope: BELYBUZ only (service marketplace and intervention operations in France, with a controlled path toward Algeria and international expansion). This document does not apply to BUSY.N or NEXORA.

## North-star proposition

BELYBUZ should not be positioned as a generic classifieds or booking site. Its differentiator should be a trusted, traceable service-operation network: each intervention is matched, prepared, executed, verified, settled and reviewed through one coherent lifecycle.

Promise to users: fewer surprises, clear responsibilities, transparent status, documented evidence, and fair handling when something goes wrong.

## Differentiating capabilities to validate

### 1. Mission Passport
Every intervention receives a durable mission record with:
- agreed scope, location precision appropriate to the task, time window and parties;
- clear price breakdown and cancellation terms;
- checklist tailored to the service category;
- before/after evidence only when necessary and with consent;
- timestamped status changes and a dispute-ready activity history;
- completion confirmation by the relevant parties.

Privacy: never collect continuous location by default; use minimal, time-limited location sharing only where operationally justified.

### 2. FairMatch — explainable matching
Match clients and intervenants using declared skills, service area, availability, certifications where relevant, language, accessibility needs, price range and prior verified service outcomes.

Requirements:
- explain the principal reasons for a match;
- never infer protected or sensitive traits;
- do not let opaque reputation scores automatically exclude a person;
- allow human override and correction;
- monitor unfair outcome patterns and provide an appeal path.

### 3. Trust & Safety Desk
A structured workflow for identity/status checks where legally appropriate, incident reporting, evidence preservation, escalation, response deadlines, and resolution outcomes.

The system must distinguish:
- verified fact;
- user-reported allegation;
- automated signal requiring human review;
- final decision and its author.

No automated accusation, sanction, or financial penalty solely from an AI score.

### 4. ClearPrice — transparent pricing
Before confirmation, show the client price, intervenant compensation, platform fee, taxes where applicable, cancellation/refund rules and any optional charges. Explain changes before consent.

Pricing experiments must be versioned, bounded, monitored for unfairness, and reversible. Do not use sensitive personal data or exploit urgency.

### 5. Proof-of-Service without surveillance
Offer a short, category-specific checklist and optional evidence capture. Use data minimization, clear retention periods, access controls and deletion workflows. Do not require photos of people, homes, identity documents or sensitive areas unless strictly necessary and legally reviewed.

### 6. Cross-border readiness — France / Algeria
Treat each country as a separately validated launch environment:
- local legal entity and contracting model;
- consumer and worker classification analysis;
- tax/VAT and invoicing;
- payment-provider availability and permitted flows;
- personal-data transfer and hosting requirements;
- language, currency, customer support and dispute handling;
- sanctions, AML/KYC and financial controls where applicable.

Do not enable cross-border payments or onboarding merely because the interface supports another country.

### 7. Accessible service experience
Design for low digital confidence and accessibility:
- plain French and Arabic-ready internationalization architecture;
- readable contrast, keyboard support, screen-reader labels;
- clear status explanations and human support escalation;
- low-bandwidth mobile experience;
- no dark patterns or confusing consent.

## Nexus Supra — role in the product

NEXUS SUPRA can act as a supervised executive copilot across product, engineering, security, operations, finance and compliance. It should:
- continuously summarize system health, incidents, failed jobs, releases and key business indicators;
- propose product experiments with hypotheses, success metrics, costs and risks;
- detect anomalies and open evidence-backed tasks;
- prepare financial forecasts and reconciliation exceptions, never move funds autonomously;
- prepare release recommendations, never bypass approval gates;
- maintain a decision log with source evidence, confidence, owner and review date.

The “quantique” descriptor is an ambition/brand language, not a claim that the system is conscious or runs on quantum hardware.

## Prioritized delivery sequence

### P0 — Trust foundation (must precede real business operations)
- tenant and membership authorization;
- server-side object ownership and role checks;
- secure session and CSRF protections;
- append-only audit trail;
- mission write gates;
- atomic payment ledger and verified PSP webhook lifecycle;
- tenant-isolation and adversarial tests;
- backup restore drill and incident response.

### P1 — Differentiated usable product
- Mission Passport;
- explainable FairMatch;
- Trust & Safety Desk;
- ClearPrice breakdown;
- accessibility and French/Arabic-ready foundations;
- operational dashboards with human review.

### P2 — Scale and internationalization
- country-specific launch gates;
- provider redundancy and queue-based orchestration;
- analytics with privacy-safe aggregation;
- partner integrations after security and legal review.

## Measurement

Track only metrics with clear definitions and privacy controls:
- time from request to confirmed match;
- mission completion rate;
- cancellation and no-show rates by service category;
- dispute rate and resolution time;
- repeat usage and satisfaction;
- payment reconciliation exceptions;
- security incidents and cross-tenant authorization denials;
- accessibility task completion.

Never optimize conversion at the expense of safety, worker fairness, transparent pricing or user consent.

## Release gate

No feature reaches Production until its owner, threat model, data map, tests, rollback plan, support procedure, legal review (where relevant), and founder approval are recorded. This proposal is not permission to deploy, migrate, activate Stripe Live or change account permissions.
