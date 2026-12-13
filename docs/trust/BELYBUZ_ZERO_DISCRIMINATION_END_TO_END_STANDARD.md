# BELYBUZ — Zero discrimination, end to end

Status: binding product and engineering requirement for design and release review. This is not a claim of perfect prevention and not a substitute for jurisdiction-specific legal advice.

## 1. Principle

BELYBUZ must prevent unjustified discrimination throughout the member lifecycle. Every person receives equal dignity, access to lawful features, safety protections, procedural fairness, and an effective route to challenge decisions. The standard applies to staff, creators, members, moderators, automated systems, ranking, recommendations, monetization, support, partners, and AI agents.

Protected or sensitive characteristics include, as applicable under local law: sex, sexual orientation, gender identity and expression, sex characteristics/intersex status, race, colour, ethnic or national origin, nationality, disability, age, health, religion or belief, political or philosophical opinion, social or economic situation, language, and other legally protected characteristics.

## 2. Equal treatment across the product

Audit for direct and indirect discrimination in:
- Registration, identity and age assurance, account recovery and verification.
- LIVE creation, discovery, invitations, admission, chat, gifts, replay and reporting.
- Posts, comments, search, recommendations, ranking, feeds, trends and content labels.
- Creator eligibility, reach, monetization, payouts, fees, rewards and commercial opportunities.
- Moderation, detection, enforcement, appeals, support response times and account reinstatement.
- Accessibility, language support, product pricing, customer service and partner integrations.

Equivalent conduct must be assessed under equivalent rules. Harassment and hateful conduct targeting any protected group receive equal protection. Lawful criticism, debate, satire, education, journalism, religion and political expression must not be suppressed merely because they are controversial or unpopular.

## 3. Sensitive data minimization

- Do not require members to disclose protected characteristics.
- Do not infer sexual orientation, gender identity, race, religion, health, disability or political beliefs from names, photos, voice, contacts, behavior or content for eligibility, targeting, ranking, monetization or enforcement.
- Optional pronouns and self-description must be user-controlled, private by default, editable and removable.
- Never require medical records, transition evidence, biometric analysis or physical checks to join a community.
- Treat any sensitive personal data processing under GDPR Article 9 and other applicable law: establish a valid condition, specific purpose, necessity, minimization, access controls, retention limits, transparency and data-subject rights before processing. Avoid collection where possible.

## 4. AI and algorithmic fairness

- Protected traits must not be used as hidden ranking or monetization features.
- Evaluate disparate outcomes across relevant groups only where lawful, necessary and privacy-preserving; do not create sensitive profiles merely to run fairness tests.
- Test false-positive and false-negative rates across languages, accents, dialects, disability-related communication and cultural contexts.
- Require explainable decision reasons, human review for serious sanctions, accessible appeals and correction of model errors.
- No AI agent may invent eligibility rules or override this standard. TRUST must be operationally independent from growth and revenue incentives.

## 5. Moderation and remedies

- Apply clear, behavior-based rules consistently.
- Protect targets of discrimination while allowing lawful disagreement and criticism.
- Provide accessible reporting, reasons for material restrictions, proportionate sanctions, human appeal and restoration when decisions are wrong.
- Do not ban or downrank a person solely for identity, pronouns, lawful affiliation, protected expression or participation in a lawful community.
- Do not use IP address, shared devices, location or household/network association alone to infer identity or justify adverse action.

## 6. Governance and evidence

Before release of each feature:
1. Complete an equality and privacy impact assessment proportionate to risk.
2. Identify direct/indirect discrimination pathways and abuse scenarios.
3. Define measurable fairness and accessibility tests, baselines, owners and remediation thresholds.
4. Test with diverse users and languages, including assistive technologies.
5. Keep auditable records of policy versions, model versions, decisions, overrides and appeals, with minimized data and retention.
6. Provide an accessible complaints channel and publish meaningful transparency reporting.
7. Reassess after material model, product, legal or incident changes.

## 7. Release gates

P0 — do not release if:
- Protected traits influence access, visibility, eligibility, price, monetization or enforcement without a documented lawful and proportionate basis.
- Sensitive identity is inferred or collected unnecessarily.
- Equivalent conduct receives materially unequal treatment.
- A serious automated restriction lacks meaningful human appeal.
- Accessibility or language failures prevent a group from using essential safety or appeal features.

P1 — improve and monitor:
- Expand representative testing and accessibility coverage.
- Improve language and dialect robustness.
- Publish aggregate transparency and fairness metrics where safe and lawful.

## 8. Honest guarantee

“Zero discrimination” is BELYBUZ's design objective and enforceable internal standard, not a technically provable promise that no incident can ever occur. The operational commitment is to prevent foreseeable discrimination, detect disparities, respond quickly, remedy harm, document outcomes and continuously improve. No production launch until the P0 controls are implemented and independently validated.
