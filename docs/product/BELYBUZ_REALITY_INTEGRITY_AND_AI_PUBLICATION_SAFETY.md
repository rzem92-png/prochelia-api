# BELYBUZ — Reality integrity and AI publication safety

Status: product and policy specification. This document does not claim that the controls are implemented or operational.

## 1. Non-negotiable principle

BELYBUZ must not let AI alter, fabricate, misattribute or publish a person's reality in a way that deceives viewers, damages a person's reputation, manufactures conflict or falsely represents what someone said, did, witnessed or endorsed.

No AI system may autonomously publish, start, edit, replace, interrupt or materially alter a person's LIVE or public post in that person's identity or on that person's behalf.

## 2. Creator control and consent

- The creator remains the final publisher of their own content.
- AI may prepare optional drafts, captions, translations, accessibility descriptions, editing suggestions or clearly labelled synthetic creative material.
- Any material AI-generated or AI-altered change to meaning, identity, voice, face, actions, chronology, context or factual claims requires explicit informed approval by the creator before publication.
- No silent substitution of a LIVE feed, replay, audio, image, caption, translation or post.
- No AI impersonation, voice cloning, face replacement or fabricated endorsement presented as authentic.
- No AI-generated words may be attributed to a real person as a verbatim statement unless verified against the original source and approved where appropriate.
- Preserve the original source and a clear edit/provenance history for material transformations, subject to privacy, safety and lawful retention rules.
- Provide a way to reject AI edits and publish the creator's unaltered original.
- Do not use AI to insert false statements, fabricated evidence, misleading context or false allegations about a person.

## 3. LIVE safeguards

- AI may assist with optional real-time captions, translation, accessibility and safety warnings, but must not silently change the audiovisual reality of a LIVE.
- No synthetic interruption, scene substitution, voice substitution, facial manipulation or insertion of statements into a live broadcast.
- Material transformations must be visibly disclosed and explicitly enabled by the creator; viewers must not be misled into believing synthetic material is authentic.
- If an AI safety system detects a credible imminent risk, it may apply narrowly scoped protective measures such as temporarily holding a comment or disabling a risky interaction. It must not fabricate or rewrite the creator's broadcast.
- A service outage or uncertain AI result must fail safely: preserve the original feed or clearly show that a feature is unavailable. Never invent missing content.

## 4. False information, defamation and harmful manipulation

Prohibit:
- Fabricated claims, fake screenshots, synthetic recordings or forged documents presented as genuine evidence.
- False attribution of statements, actions, affiliations, endorsements or criminal conduct.
- Deliberate deceptive edits that materially reverse meaning or remove essential context.
- Coordinated AI-generated disinformation, impersonation, harassment, intimidation or reputational attacks.
- Non-consensual synthetic intimate imagery, sexual deepfakes, extortion and targeted abuse.
- AI-generated claims presented as verified facts when evidence is absent or uncertain.

Permit good-faith criticism, satire clearly understood as satire, opinion, journalism, documentary work, debate, public-interest reporting and lawful political or historical discussion. Criticism of a person, institution, company, policy or public decision is not automatically misinformation or abuse.

## 4A. Public figures and elected officials

The same reality-integrity protections apply to presidents, heads of state and government, elected officials, candidates, public servants and other public figures.

- Do not publish or distribute AI-generated or materially manipulated video, audio or imagery that depicts a public figure doing, saying or endorsing something they did not actually do, say or endorse, when it is presented or likely to be understood as authentic.
- Prohibit deceptive face swaps, voice clones, fabricated speeches, fake press conferences, false emergency announcements and fabricated evidence attributed to a public figure.
- BELYBUZ adopts a stricter public-figure media rule: do not publish AI-generated or materially manipulated image, audio or video depicting a real public figure, even if labelled parody, satire or synthetic. Permit authentic, unaltered source footage with rights clearance, and preserve political criticism, satire in text, journalism and documentary commentary that does not fabricate the person's likeness, voice, actions or statements. Labels are not an exception to this prohibition.
- Preserve and permit authentic journalism, documentary footage, criticism, political debate, historical material and commentary, including criticism of presidents and governments.
- Do not prohibit genuine footage merely because it depicts a president or public figure. The rule targets deceptive fabrication and misleading manipulation, not the identity or political viewpoint of the person depicted.
- For uncertain authenticity, do not assert that a video is genuine or fabricated without evidence. Restrict recommendation or monetization pending qualified human review where there is a credible risk of serious deception; provide reasons and an appeal route.
- No AI system may autonomously create or publish a deceptive depiction of a public figure.

## 5. Moderation, sanctions and account termination

- Do not permanently ban an account solely because an automated model labels content false, offensive or harmful.
- Serious sanctions require documented evidence, contextual assessment and trained human review, except narrowly scoped temporary protective restrictions needed to address a credible imminent risk.
- Assess the actual conduct, intent where reasonably knowable, reach, harm, repetition, context, authenticity and available evidence.
- Distinguish deliberate fabrication and impersonation from mistakes, disputed facts, satire, quotation, translation errors, good-faith reporting and legitimate criticism.
- For substantiated severe violations—such as deliberate impersonation causing serious harm, fabricated evidence used to target someone, credible threats, doxxing, coordinated harassment or repeated intentional evasion—apply proportionate sanctions up to permanent account termination.
- Give the affected user a clear reason, identify the relevant rule and evidence category, and provide an accessible appeal and human review route.
- Preserve relevant evidence securely and proportionately; do not expose victims or sensitive personal data in public moderation notices.
- No public humiliation, retaliatory exposure or automatic public accusation.

## 6. AI governance and audit

- Every AI-assisted publication feature must have a defined purpose, permission scope, consent state, provenance record, rollback path and owner.
- Publication APIs must enforce creator authorization server-side; a client-side toggle is not sufficient.
- Keep immutable or tamper-evident audit events for material transformations and publication approvals, with privacy-preserving retention limits.
- Separate model suggestions from user-approved content and from the final published artifact.
- Test against impersonation, prompt injection, context stripping, fabricated evidence, multilingual mistranslation, deepfake abuse, false positives and adversarial editing.
- Provide a kill switch for AI transformation features and a safe fallback to unmodified original content.
- High-impact enforcement and identity decisions require human oversight, reasons, appeal and audit.
- Do not claim perfect detection, zero false positives or complete prevention.

## 7. Release acceptance gates

Do not release AI-assisted LIVE or publication features until tests prove:
1. No AI publication or material edit occurs without explicit creator authorization.
2. The original source remains recoverable and distinguishable from transformed derivatives.
3. No synthetic statement, voice, face or action is presented as authentic.
4. Captions and translations can be corrected or disabled without altering the source.
5. High-risk moderation actions are reviewable, reasoned and appealable.
6. Legitimate criticism, journalism, satire and good-faith disagreement are not automatically sanctioned.
7. Service failure preserves the original or clearly disables the feature.
8. Audit evidence records who authorized each material publication or transformation.
9. Security tests show that another user, agent or tenant cannot publish under the creator's identity.
10. Human reviewers can reverse an erroneous restriction and restore access where appropriate.

## 8. Implementation status

This is a specification only. It does not prove that LIVE transport, publication authorization, provenance, moderation, appeals, deepfake detection, human review or account-ban controls are implemented. Each must be built, tested and independently evidenced before public launch.


## Implementation evidence boundary — 13 December 2026

A deterministic preflight helper, `src/belybuz/reality-integrity-publication-policy.js`, and its unit tests have been added on the BELYBUZ TRUST draft branch. The helper blocks synthetic or materially manipulated public-figure depictions and requires provenance, rights clearance, creator approval, visible disclosure and depicted-person consent for other transformed real-person media. It is not a detector and does not verify its input evidence. It is not yet wired to upload, media-processing, LIVE, replay or publication API routes. Do not claim operational enforcement or enable those routes until server-side integration, independent evidence verification, durable audit logging, human review and end-to-end negative tests are complete.
