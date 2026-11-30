# BELYBUZ — Prelaunch compliance evidence checklist
**Snapshot:** 30 November 2026  
**Scope:** France / EU pilot, marketplace/intermediation, service providers, payments, AI-assisted operations; separate Algeria readiness track.  
**Status:** All items are **NOT VERIFIED** unless evidence is linked and reviewed. This checklist is not legal advice or a conformity certification. Applicability must be assessed against the actual business model, contractual roles, data flows, and launch scope by qualified counsel / DPO.

## Release gate

- [ ] **NO-GO** remains in force until all applicable P0 items have evidence, owners, review dates, and written approval.
- [ ] No real user data, real payments, public launch, or country activation until the relevant gates are signed off.
- [ ] Test/sandbox evidence must be clearly separated from production evidence.
- [ ] Evidence must be versioned and linked; a checked box without proof is not completion.

## Evidence status key
- **NOT VERIFIED** — no reviewed proof attached.
- **IN PROGRESS** — owner and evidence location recorded; review incomplete.
- **PASS** — evidence reviewed, scope/date/version recorded, approver identified.
- **BLOCKED** — dependency or legal/technical issue prevents approval.
- **N/A** — only with written applicability rationale and reviewer.

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|
| GOV-01 | P0 | Define BELYBUZ legal entity, operator identity, establishment, contact and accountable signatories | Registration, legal notice draft, counsel review | TBD | NOT VERIFIED |
| GOV-02 | P0 | Map contractual roles: platform, client, professional/provider, company, PSP, processors, possible joint controllers | Role map + contract architecture | TBD | NOT VERIFIED |
| GOV-03 | P0 | Scope each launch country, activity, user category, service type and regulated activity exclusions | Country/activity matrix | TBD | NOT VERIFIED |
| GOV-04 | P0 | Written legal/DPO review and approval; no “compliant/certified” claim without proof | Signed review and open-issues register | TBD | NOT VERIFIED |

## RGPD / personal data — France & EU

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| GDPR-01 | P0 | Data inventory by feature, category, source, subject, recipient, location, purpose and sensitivity | Data-flow map | TBD | NOT VERIFIED |
| GDPR-02 | P0 | Lawful basis per purpose; necessity, proportionality, compatibility and special-category assessment | Processing register + basis matrix | TBD | NOT VERIFIED |
| GDPR-03 | P0 | Record of processing activities (controller and processor, as applicable) | Article 30 register | TBD | NOT VERIFIED |
| GDPR-04 | P0 | Clear privacy notices at collection for client, provider, company, staff/admin and other audiences | Notice versions + screenshots/tests | TBD | NOT VERIFIED |
| GDPR-05 | P0 | Rights workflows: access, rectification, erasure, restriction, portability, objection; identity verification, deadlines, exceptions, audit trail | Procedure + test evidence | TBD | NOT VERIFIED |
| GDPR-06 | P0 | Consent inventory; separate optional purposes; withdrawable consent; proof of consent; no pre-ticked boxes | Consent records + UX tests | TBD | NOT VERIFIED |
| GDPR-07 | P0 | Cookies/trackers inventory and consent configuration; non-essential trackers blocked until valid consent where required | Scan + consent logs + screenshots | TBD | NOT VERIFIED |
| GDPR-08 | P0 | Processor/subprocessor register, Article 28 contracts, security guarantees, instructions, assistance, audit and subprocessors | Signed DPAs + register | TBD | NOT VERIFIED |
| GDPR-09 | P0 | EU/non-EU transfers: destination, access, transfer mechanism, assessment, supplementary measures | Transfer inventory + TIA/contract evidence | TBD | NOT VERIFIED |
| GDPR-10 | P0 | Retention schedule by record type, trigger, legal basis, archive, deletion/pseudonymisation and backup treatment | Retention schedule + automated tests | TBD | NOT VERIFIED |
| GDPR-11 | P0 | DPIA screening; complete DPIA if processing likely high-risk; risk mitigations and approval | Screening + AIPD where applicable | TBD | NOT VERIFIED |
| GDPR-12 | P0 | Incident response: triage, evidence preservation, controller/processor escalation, breach register, 72-hour assessment/notification process, affected-person communications when required | Playbook + tabletop test | TBD | NOT VERIFIED |
| GDPR-13 | P1 | Access controls, least privilege, MFA, audit logs, encryption, key management, secure deletion, vulnerability/patch process | Security evidence pack | TBD | NOT VERIFIED |
| GDPR-14 | P1 | Data protection by design/default; privacy-safe analytics; minimisation; pseudonymisation; no sensitive data in logs | Architecture review + test suite | TBD | NOT VERIFIED |
| GDPR-15 | P1 | Data export, account closure and deletion verified end-to-end including dependencies, third parties and backup restore lifecycle | E2E test evidence | TBD | NOT VERIFIED |

## France / EU consumer & marketplace information

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| FR-01 | P0 | Legal notice: operator identity, address/contact, registration and publication details as applicable | Published legal notice + counsel review | TBD | NOT VERIFIED |
| FR-02 | P0 | Pre-contract information: service characteristics, total price, fees/taxes, payment, performance, cancellation/termination and complaint channels | Checkout screenshots + test | TBD | NOT VERIFIED |
| FR-03 | P0 | Identify provider/trader status (professional/non-professional), role of platform and who contracts with whom | Offer-page UI + terms | TBD | NOT VERIFIED |
| FR-04 | P0 | Marketplace/intermediation explanation; ranking criteria, paid ranking, financial/contractual links and sponsored placement disclosure | Transparency page + UI test | TBD | NOT VERIFIED |
| FR-05 | P0 | Cancellation/withdrawal rules, applicable exceptions, express request for early performance and any loss of right where legally permitted | Terms + UX evidence | TBD | NOT VERIFIED |
| FR-06 | P0 | Complaint process, response SLAs, escalation, mediation information where applicable, refund/chargeback handling | Support policy + test evidence | TBD | NOT VERIFIED |
| FR-07 | P0 | Order confirmation, durable-medium contract details, invoices and records | E2E receipt/invoice tests | TBD | NOT VERIFIED |
| FR-08 | P1 | Reviews/ratings: authenticity, moderation, ranking, sponsored content and misleading claims controls | Policy + implementation tests | TBD | NOT VERIFIED |
| FR-09 | P1 | No dark patterns, fake urgency, hidden fees, preselected paid extras or deceptive consent | UX review report | TBD | NOT VERIFIED |
| FR-10 | P1 | Professional/provider verification, contact details, service eligibility and any required registration/licence/insurance | Verification policy + sample records | TBD | NOT VERIFIED |

## DSA / online intermediary / platform work — applicability assessment

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| DSA-01 | P0 | Written scope assessment: intermediary, hosting, online platform, marketplace, exemptions and size-based obligations | Counsel scope memo | TBD | NOT VERIFIED |
| DSA-02 | P0 | Accessible illegal-content/reporting mechanism and notices, action records and user communication, where applicable | Flow + test cases | TBD | NOT VERIFIED |
| DSA-03 | P0 | Moderation policy, reasons for restrictions, appeals/reconsideration and complaint handling, where applicable | Policy + test evidence | TBD | NOT VERIFIED |
| DSA-04 | P0 | Trader traceability/onboarding verification and reasonable checks, where applicable | Verification procedure + evidence | TBD | NOT VERIFIED |
| DSA-05 | P1 | Ranking/recommendation transparency and advertising identification; user controls where required | UX + policy + test | TBD | NOT VERIFIED |
| DSA-06 | P1 | Systemic-risk, transparency reporting, contact-point and authority-request duties only if applicable to the service category/size | Scope memo + evidence | TBD | NOT VERIFIED |

## Platform work / algorithmic management — urgent 2 December 2026 transposition gate

Directive (EU) 2024/2831 has a Member-State transposition deadline of **2 December 2026**. BELYBUZ must not assume it is outside scope based on labels such as “independent provider” or “marketplace”; counsel must assess the factual organization/control and how Nexus Supra allocates, monitors, evaluates, prices, suspends or deactivates providers.

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|
| PW-01 | P0 | Assess whether the service is a digital labour platform and whether any provider may qualify as a person performing platform work; assess factual employment-status tests and national implementation | France counsel scope memo, activity/control matrix | TBD | NOT VERIFIED |
| PW-02 | P0 | Check France’s transposition status and applicable national rules effective by 2 Dec 2026; track official publication and commencement | Current official texts + counsel note | TBD | NOT VERIFIED |
| PW-03 | P0 | Inventory all algorithmic monitoring/decision systems affecting providers (ranking, matching, pricing, task allocation, evaluation, sanctions, access/deactivation); establish transparency, lawful data, human review and override controls | Algorithm register + user/provider notices + audit tests | TBD | NOT VERIFIED |
| PW-04 | P0 | Prevent fully automated decisions that materially affect status, access, earnings, safety or rights without required human oversight; provide explanations, contest/appeal and correction routes | Permission matrix + tested appeal and human override | TBD | NOT VERIFIED |
| PW-05 | P0 | Risk assessment for health/safety, psychosocial and ergonomic impacts; prevent undue pressure, discriminatory or unsafe incentives; effective reporting channels | Risk assessment + provider safety procedure + tabletop | TBD | NOT VERIFIED |
| PW-06 | P1 | Provider and representative information/consultation obligations and regulator reporting, where applicable | Counsel applicability memo + operational procedure | TBD | NOT VERIFIED |

## AI Act — current application dates and Nexus Supra classification

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| AI-06 | P0 | AI Act applicability/classification per Nexus Supra feature: employment/recruitment, worker management, access to essential services, profiling and other Annex III use cases; document provider/deployer role | Feature-by-feature classification memo | TBD | NOT VERIFIED |
| AI-07 | P0 | Article 50 transparency: identify AI interaction; label generated/manipulated content as applicable; ensure any required machine-readable synthetic-content marking | UX/content test evidence + technical marking report | TBD | NOT VERIFIED |
| AI-08 | P0 | AI literacy training for staff/operators and documented training for people supervising AI systems | Training plan + attendance/evaluation | TBD | NOT VERIFIED |
| AI-09 | P0 | Check prohibitions already applicable and the 2 Dec 2026 provisions; filter features/content, test abuse prevention and escalation | Prohibited-practices review + test suite | TBD | NOT VERIFIED |
| AI-10 | P1 | Track Annex III high-risk obligations currently scheduled from 2 Dec 2027 and Annex I product-embedded high-risk rules from 2 Aug 2028; prepare governance/documentation before deadlines | Regulatory roadmap + reassessment dates | TBD | NOT VERIFIED |

## Payments, finance, tax & e-invoicing

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| FIN-01 | P0 | PSP/licensing analysis: BELYBUZ does not improperly hold, receive or transmit regulated funds; funds flow approved | Counsel/PSP written analysis | TBD | NOT VERIFIED |
| FIN-02 | P0 | PSP onboarding, KYC/KYB, payout eligibility, safeguarding and split-payment responsibilities | Sandbox + PSP contract | TBD | NOT VERIFIED |
| FIN-03 | P0 | Double-entry/ledger design, immutable financial events, reconciliation, idempotency, refunds, disputes, payout states and currency precision | Financial architecture + tests | TBD | NOT VERIFIED |
| FIN-04 | P0 | Taxes/VAT, commission, fee disclosure, invoice obligations, tax records and country-specific treatment | Tax counsel memo + test invoices | TBD | NOT VERIFIED |
| FIN-05 | P0 | Separate client funds, provider payouts, platform revenue, fees, refunds and chargebacks; no misleading zero/incomplete financial summaries | Ledger reconciliation report | TBD | NOT VERIFIED |
| FIN-06 | P0 | Real payment E2E in sandbox including webhook signature, replay, duplicate, failure, refund, payout and reconciliation | Signed test evidence | TBD | NOT VERIFIED |
| FIN-07 | P1 | France 2026 e-invoicing/e-reporting qualification and platform/partner obligations; phased applicability and vendor choice | Counsel/accountant memo + roadmap | TBD | NOT VERIFIED |

## Nexus Supra / automated decision and governance

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| AI-01 | P0 | Map automated decisions/recommendations, affected persons, purpose, input data, impact and human override | Algorithm inventory | TBD | NOT VERIFIED |
| AI-02 | P0 | No autonomous binding contracts, real-money actions, payouts, legal commitments, user sanctions or irreversible actions without approved policy and human control | Permission matrix + safety tests | TBD | NOT VERIFIED |
| AI-03 | P0 | Human review, explanation, appeal, audit trail, stop switch and rollback for consequential actions | Governance policy + drills | TBD | NOT VERIFIED |
| AI-04 | P1 | Algorithmic-management/platform-work legal assessment, worker status, transparency, profiling and monitoring limits | Counsel memo | TBD | NOT VERIFIED |
| AI-05 | P1 | Bias/fairness, quality, robustness, abuse, hallucination and monitoring tests with defined thresholds | Evaluation report | TBD | NOT VERIFIED |\n| AI-06–10 | P0/P1 | Detailed AI Act feature classification, Article 50 transparency, literacy, prohibitions and forward high-risk roadmap | See dedicated AI Act section above | TBD | NOT VERIFIED |

## Accessibility, cybersecurity and operational readiness

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|---|
| OPS-01 | P0 | Accessibility scope assessment; applicable accessibility requirements, WCAG-based audit and remediation | Audit + remediation evidence | TBD | NOT VERIFIED |
| OPS-02 | P0 | Secure SDLC, threat model, secrets, dependency scans, incident contacts, backup/restore and recovery objectives | Security/BCP pack | TBD | NOT VERIFIED |
| OPS-03 | P0 | Tenant isolation, authorization matrix, IDOR tests, session expiry/revocation, admin actions and data export/erasure tests | Security acceptance report | TBD | NOT VERIFIED |
| OPS-04 | P0 | Production monitoring, alerting, logs with minimisation, incident ownership and operational runbooks | Runbook + tabletop | TBD | NOT VERIFIED |
| OPS-05 | P0 | Restore test with integrity verification, reconciliation and documented RPO/RTO; backup encryption/key recovery/retention | Restore evidence | TBD | NOT VERIFIED |
| OPS-06 | P1 | Mobile, keyboard, screen reader, contrast, zoom, error messages, responsive and performance tests | Accessibility/performance report | TBD | NOT VERIFIED |

## Algeria — separate launch gate

Do **not** treat EU documentation or hosting assumptions as sufficient for Algeria. Obtain a local counsel and technical/banking/PSP review.

| ID | Priority | Requirement / evidence to collect | Evidence artifact / link | Owner | Review date | Status |
|---|---|---|---|---|---|
| DZ-01 | P0 | Confirm Law 18-07 as amended, current implementing texts, ANPDP authority, declarations/authorisations and controller obligations | Local counsel memo citing current primary texts | TBD | NOT VERIFIED |
| DZ-02 | P0 | Confirm DPO requirement, breach notification deadlines, DPIA and sensitive-data requirements for the actual processing | Written legal matrix | TBD | NOT VERIFIED |
| DZ-03 | P0 | Data location, hosting, remote access and transfers from Algeria; prior authorisation/adequacy/exception rules confirmed | Data-flow + authorisation evidence | TBD | NOT VERIFIED |
| DZ-04 | P0 | PSP/banking, FX, settlement, AML/KYC, consumer rules, taxes, invoicing and local entity/partner requirements | Country financial/legal pack | TBD | NOT VERIFIED |
| DZ-05 | P0 | Local-language notices/contracts/support and enforceability; French/Arabic versions reviewed | Reviewed language versions | TBD | NOT VERIFIED |
| DZ-06 | P1 | Country-specific service eligibility, insurance, licensing and platform-work requirements | Activity-by-activity matrix | TBD | NOT VERIFIED |

## Evidence review record

For each **PASS**, record: requirement ID; scope; artifact URL/file and hash/version; test or review date; reviewer; limitations; follow-up; expiry/re-review date. For legal evidence, record counsel jurisdiction, date, and assumptions. For technical evidence, record commit SHA, environment, test results, and whether production or isolated Preview.

## Source checkpoints (official / primary where available)

- CNIL — Documenter la conformité: https://www.cnil.fr/fr/documenter-la-conformite
- CNIL — Violations de données personnelles: https://www.cnil.fr/fr/violations-de-donnees-personnelles-les-regles-suivre
- CNIL — Gérer la sous-traitance: https://www.cnil.fr/fr/securite-gerer-la-sous-traitance
- DGCCRF — Obligations d'information des plateformes numériques: https://www.economie.gouv.fr/dgccrf/laction-de-la-dgccrf/les-enquetes-et-les-controles/les-obligations-dinformation-des-plateformes-numeriques
- Service-Public — Achat à distance / information précontractuelle: https://www.service-public.gouv.fr/particuliers/vosdroits/F10483
- European Commission — DSA Q&A: https://digital-strategy.ec.europa.eu/fr/faqs/digital-services-act-questions-and-answers\n- EUR-Lex — Directive (EU) 2024/2831, platform work (transposition deadline 2 Dec 2026): https://eur-lex.europa.eu/eli/dir/2024/2831/oj/fra\n- EUR-Lex — AI Act consolidated text (27 July 2026): https://eur-lex.europa.eu/legal-content/EN/ALL/?uri=OJ%3AL_202401689\n- European Commission — AI Act implementation timeline: https://ai-act-service-desk.ec.europa.eu/en/ai-act/timeline/timeline-implementation-eu-ai-act
- Algeria Official Gazette source for Law 25-11 amending Law 18-07 (24 July 2025): https://douane.gov.dz/IMG/pdf/loi_18-07_du_24_07_2025_fr_dz.pdf

**Review reminder:** links are source checkpoints, not a complete legal analysis. Confirm the latest texts and applicability before launch.
