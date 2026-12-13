# BELYBUZ COMMUNITIES — LIVE affinity spaces and equal access

Status: implementation contract and deterministic policy helper; not a legal opinion and not a production-ready LIVE service.

## Product scope
BELYBUZ may offer LIVE discovery labels and voluntary affinity spaces for LGBTQIA+ topics and communities, including gay men, lesbian women, bisexual people, trans people, non-binary people, allies, and open-to-all discussions. Labels describe the subject or intended community focus of a room; they do not establish or verify the identity of any participant.

## Equal-access and privacy defaults
- No medical, biometric, physical, identity-document, or transition-status checks.
- No collection or inference of sexual orientation or gender identity for admission, ranking, targeting, or enforcement.
- No mandatory disclosure of identity. A user's voluntary choice to enter an affinity space must not be stored as a sensitive profile attribute by this policy.
- Community opt-in is a user-controlled room preference, not proof that the person belongs to a protected group.
- Host approval may apply neutral moderation and account-safety criteria; it must never become an identity test.
- No blanket protected-trait exclusion. Any proposed closed peer-support or protected-space exception requires documented, country-specific legal review before activation.
- LIVE recording is off by default. Recording, replay, clipping, or redistribution requires separate product, privacy, consent, and legal controls.
- Moderation, reporting, and appeals are mandatory. Apply the same rules to homophobic, biphobic, transphobic, and other discriminatory harassment while preserving lawful discussion, criticism, education, and support.

## Access modes
1. OPEN: anyone may join subject to neutral safety rules.
2. COMMUNITY_OPT_IN: a user voluntarily chooses to enter a room focused on a community/topic; this is not identity verification.
3. HOST_APPROVED: the host may approve based on neutral safety and room-management criteria, never protected identity.

Age policies may be ALL_AGES or ADULTS_ONLY. An adults-only room must use a separate, proportionate age-assurance control; do not collect more age data than necessary.

## Legal release gate
The policy helper is a technical safeguard, not a determination that every sex- or orientation-specific exclusion is lawful. Before enabling any genuinely exclusive room, obtain country-by-country legal review of the objective, necessity, proportionality, access criteria, data processing, and equality-law exceptions. A room marketed to a community should default to welcoming voluntary participation rather than excluding people based on inferred or declared protected traits.

## Technical boundary
The module src/belybuz/community-live-policy.js is a pure deterministic validator/admission decision helper. It does not create LIVE rooms, authenticate users, persist memberships, enforce moderation, verify age, provide streaming, or connect to TRUST. API integration, durable storage design, abuse controls, privacy review, accessibility review, and end-to-end tests remain separate gates. Production remains NO-GO until those gates are independently validated.

## Pronouns, gender identities and expression

The member experience must explicitly support:
- Pronouns: elle, il, iel, they, she, he, ze, custom pronouns, multiple pronouns, or no pronouns.
- Gender identities: woman, man, non-binary, agender (without a gender), genderfluid, bigender, pangender, genderqueer, questioning, self-described, or not disclosed.
- Gender expression: feminine, masculine, androgynous, neutral, fluid, variable, self-described, or not disclosed.
- Intersex is a sex characteristic, not a gender identity or pronoun. Never infer a person's gender identity from being intersex.

Pronouns and self-description are optional, user-authored profile presentation fields, never admission criteria. The member controls visibility (private by default, community, or public), can leave fields blank, change them, or remove them. Custom text must be safely rendered as plain text. These sensitive fields must not drive recommendations, advertising, risk scores, enforcement, monetization, or eligibility.

The helper currently validates the vocabulary and display settings only. It does not persist profile data. Any future storage or public display requires a separate privacy/legal design, clear purpose and retention limits, access controls, and a user-facing edit/delete mechanism.

## Universal non-discrimination requirement

The BELYBUZ Zero Discrimination, End-to-End Standard applies to every community and every LIVE. No member may be denied access, visibility, creator opportunity, monetization, safety response, or appeal because of a protected or sensitive characteristic. This includes sex, sexual orientation, gender identity/expression, sex characteristics/intersex status, race, ethnicity, nationality, disability, age, health, religion or belief, political/philosophical opinion, social/economic situation and language, subject to applicable law.

Community focus is a discovery and discussion context, not a basis for inferring or verifying a member's identity. Equal protection applies to LGBTQIA+ members and to every other member. Moderation is behavior-based and consistent; lawful debate and criticism remain protected.
