# BELYBUZ — Consumer ADR and platform-work legal monitoring update

**Review date:** 30 November 2026  
**Status:** DRAFT / MONITORING ONLY / NOT LEGAL OPINION  
**Release status:** NO-GO for production or territory/model activation pending counsel and human approval.

This note supplements `BELYBUZ-territory-model-matrix.md`. It records official-source status, not a compliance conclusion.

## 1. Consumer alternative dispute resolution (ADR)

### Directive (EU) 2025/2647

The Directive of 16 December 2025 amends the EU consumer ADR framework following discontinuation of the European Online Dispute Resolution (ODR) platform.

- Transposition deadline: **20 March 2028**.
- Application date: **20 September 2028**.
- In force at EU level; Member-State transposition is pending.
- It strengthens accessible information about ADR, digital/non-digital access, human review of automated ADR outcomes, cross-border assistance and trader participation rules.
- It removes references to the discontinued EU ODR platform; BELYBUZ must not direct consumers to that platform.

Official text: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=celex%3A32025L2647

### French transposition proposal — not enacted

Draft bill NOR **ECOM2623486L**, dated 25 November 2026, titled *Projet de loi portant diverses dispositions d’adaptation au droit de l’Union européenne en matière économique, financière, énergétique, de consommation, de santé et de travail*, is marked “Texte soumis à la délibération du Conseil des ministres”. It is not enacted law.

Article 11 proposes authorizing an ordinance, within nine months after promulgation, to transpose Directive 2025/2647. Article 10 proposes abrogations within the Consumer Code; the scope and effect require legal review. Do not rely on any proposed amendment before promulgation, publication and effective-date confirmation.

Official draft: https://www.legifrance.gouv.fr/contenu/Media/files/autour-de-la-loi/legislatif-et-reglementaire/actualite-legislative/2026/pjl_ecom2623486l_cm_25.11.2026.pdf (Article 11, p. 17/144)

### BELYBUZ controls to build/verify

- Direct complaint intake and documented escalation, with accessible channels.
- Consumer-facing information about the competent mediator/ADR process in applicable contract/website/complaint responses.
- Maintain direct customer-service resolution before ADR where legally required; do not impose disproportionate form/content barriers.
- Preserve complaint evidence, dates, decisions, reasoned responses, appeal and human review.
- Keep digital and non-digital access where required; accessibility and language must be assessed.
- Clearly identify the contracting trader and BELYBUZ's role; don't promise guaranteed resolution.
- Do not use the EU ODR platform or link as an available remedy.
- Review future automated complaint triage: automation must not make an irreversible legal/financial decision or deny a user's remedy without appropriate human review.

**Status:** `SOURCE-IDENTIFIED`; France implementation `PENDING`; BELYBUZ controls `OPEN`; counsel `REQUIRED`.

Current French Consumer Code mediation provisions:
- L.611-1 / L.611-2 scope: https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032224821/
- L.612-1 right to consumer mediation: https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032224762/
- R.612-1 process accessibility/free for consumers: https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006069565/LEGISCTA000032808320/

## 2. Directive (EU) 2024/2831 — platform work

- Transposition deadline: **2 December 2026**.
- The French Ministry's mission report published 3 November 2026 contains recommendations; it is not enacted law.
- PPL n°3081 was deposited 23 July 2026 and remains a bill, not an enacted transposition.
- The 25 November 2026 draft bill above contains no reference to Directive 2024/2831.
- The current official-source search found no enacted French transposition text. This is **NOT VERIFIED**, not a definitive claim of absence; search coverage is not exhaustive.

Official sources:
- Directive: https://eur-lex.europa.eu/eli/dir/2024/2831/oj
- DGT report (3 Nov 2026): https://travail-emploi.gouv.fr/rapport-de-la-mission-sur-la-transposition-de-la-directive-plateformes
- PPL n°3081: https://www.assemblee-nationale.fr/dyn/17/textes/l17b3081_proposition-loi

Existing French law remains separately applicable where relevant; in particular Code du travail L.7342-1 addresses platform social responsibility when the platform determines service characteristics and fixes the price:
https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000033013014/

### BELYBUZ model qualification gate

Before enabling any work-like service, counsel must review actual functions and contractual/operational control, including:

- price-setting and pricing constraints;
- assignment/matching, availability, refusal and cancellation;
- ratings, monitoring, performance, ranking and access;
- suspension/deactivation, sanctions and appeals;
- payments, deductions, social contributions, insurance and occupational safety;
- algorithmic decisions and meaningful human review.

Do not infer exclusion from the label “marketplace”, “independent provider”, or “intermediary”. Keep these features disabled until a territory/activity-specific legal memo and human release approval are recorded.

**Status:** `NOT_VERIFIED / P0 PENDING_COUNSEL`.

## 3. Evidence and release controls

For each obligation, maintain:

| Field | Required |
|---|---|
| Jurisdiction and activity model | Explicit (B2C/B2B, professional/consumer, services/content/payments) |
| Official source | URL, article/paragraph, version, publication and effective dates |
| Legal status | Enacted/in-force, draft, bill, recommendation, or not verified |
| Owner | Product, Ops, Privacy, Finance, Safety, or named counsel |
| Product evidence | Exact build, journey, policy, logs, tests, contract or procedure |
| Residual risk | Severity and mitigation |
| Reviewer | Counsel + accountable human |
| Gate | Open / pending / approved; no approval inferred from CI |

No country or business model is enabled while its required evidence is `OPEN`, `PENDING_COUNSEL`, `NOT_VERIFIED` or `BLOCKED`. Nexus Supra may monitor sources and create drafts/issues only; no legal decision, sanction, financial action or production gate may be autonomously approved.

