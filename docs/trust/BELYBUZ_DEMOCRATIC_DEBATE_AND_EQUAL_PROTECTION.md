# BELYBUZ — Democratic Debate, Open Topics & Equal Protection

**Status:** normative product policy and implementation acceptance contract; not a live moderation service.
**Governance:** TRUST independently enforces the rules; NEXUS SUPRA oversees platform risk; ÉLÉNA supports users and creators; reserved sanctions and appeals receive human review.

## 1. Open subject matter

BELYBUZ welcomes lawful discussion and creative work about nature, animals, climate, natural disasters, history, heritage, beauty, fashion, music, dance, cinema, religion, spirituality, atheism, philosophy, science, technology, politics, democracy, public policy, current affairs, geopolitics, conflicts, cultures and social questions.

No topic is prohibited merely because it is controversial, sensitive, unpopular, religious, political or emotionally difficult. Content may be subject to age-appropriate access, warnings, contextual labels, rights restrictions or lawful limits without banning the subject itself.

## 2. Equal protection and democratic expression

Protect members regardless of political opinion, religion or lack of religion, nationality, ethnicity, sex, gender, disability or other protected status. Do not rank the credibility or rights of members by ideology or identity.

Protect:
- criticism of governments, public officials, political parties, institutions and public figures;
- peaceful advocacy, protest, campaigning, satire, parody and political persuasion;
- religious expression, interfaith debate, criticism of religion and non-belief;
- historical research, journalism, documentary work, artistic expression and education;
- disagreement, including forceful disagreement, provided it does not become a prohibited threat, targeted harassment, incitement or hateful conduct.

Moderation must assess behavior and content, not whether moderators agree with a viewpoint. The same rule and sanction standard applies across political, religious and cultural viewpoints.

## 3. Boundaries that protect everyone

Prohibit:
- credible threats, targeted intimidation, stalking, doxxing and sustained harassment;
- advocacy or incitement of violence against people or groups;
- racial supremacy, dehumanization, discriminatory exclusion and coded hate where context establishes the meaning;
- violent extremist recruitment, praise or operational support;
- deliberate fabricated emergency alerts or deceptive synthetic media intended to cause harm;
- non-consensual impersonation, intimate imagery abuse, fraud and identity theft.

Do not treat criticism of an ideology, religion, state, government, policy or historical movement as hatred toward people who are associated with it. Distinguish a state or institution from a population, a faith from its adherents, and an ideology from a protected identity.

## 4. Contextual moderation and proportionate response

TRUST assesses the full context: target, wording, conversation history, language and dialect, intent indicators, reach, repetition, media provenance, credible harm and relevant local context. Keyword lists and automated scores may assist triage but cannot alone justify a permanent account ban.

Use the least restrictive effective response:
1. no action where the content is protected;
2. contextual note or warning where useful;
3. remove or limit the specific content when it violates policy;
4. temporary feature restrictions or suspension for repeated or serious violations;
5. permanent termination for severe, clearly established violations or persistent serious abuse, following human review except for immediate temporary containment.

Consider severity, repetition, reach, vulnerability of targets, imminence, prior warnings and mitigating context. Do not impose collective punishment on a community, religion, political group or audience.

## 5. Reports, evidence, decisions and appeals

- Every member can report content, a LIVE session or an account through accessible tools.
- Reports are triaged by severity and credibility; report volume alone does not prove a violation.
- Preserve only necessary evidence with restricted access, reason codes, timestamps, policy version and audit history.
- Provide the affected member with a clear reason and the rule applied, subject to lawful safety limits.
- Provide a practical appeal route; an independent human reviewer should review permanent bans and other high-impact decisions.
- Correct false positives promptly, restore content/account access where appropriate and remove expired sanctions.
- Audit error rates, appeal reversals, response times and disparate impact across supported languages and communities.

## 6. Ban evasion and identity verification

A permanently banned person may be prevented from creating or operating replacement accounts only where the association is established through reliable, lawful and proportionate evidence. Shared devices, household networks, public Wi-Fi, VPNs and IP addresses are not sufficient proof by themselves.

Use privacy-preserving eligibility checks where possible. Do not retain raw identity documents or biometric templates by default. Provide a way to challenge mistaken identity matches. Define a lawful purpose, retention period, access controls, vendor safeguards and deletion process before deploying identity verification.

## 7. Law-enforcement cooperation

TRUST maintains a legally governed channel for valid law-enforcement requests and imminent threats to life. Verify the requesting authority, jurisdiction, legal basis, scope and authenticity; disclose only the minimum information legally required; record every disclosure; notify the member when legally permitted; and publish aggregate transparency reporting.

There is no unrestricted police access to private accounts, no bulk browsing channel and no automated disclosure based solely on an AI suspicion. The platform's moderation team is not a police force and does not determine criminal guilt.

## 8. Required end-to-end implementation and release gates

The policy is not operational until the following are implemented and demonstrated on staging:
- consistent policy enforcement on signup, profiles, posts, comments, media, LIVE, replay, messaging reports, search, recommendations and monetization;
- accessible report/block/mute flows and a TRUST case-management queue;
- contextual multilingual text, image, audio and video triage with human escalation;
- server-side enforcement state that cannot be bypassed by clients, creators or agents;
- proportionate sanctions, account re-registration controls, appeal and restoration workflows;
- tenant isolation, least-privilege evidence access, immutable audit records and retention/deletion controls;
- legally reviewed law-enforcement request handling and emergency escalation;
- adversarial tests for coded hate, satire, counterspeech, political criticism, religious debate, misinformation, coordinated false reporting and ban-evasion false matches;
- fairness evaluation across viewpoints, languages and dialects, plus documented thresholds and rollback;
- DPIA and qualified legal review for GDPR, DSA and each launch jurisdiction.

Acceptance requires exact-commit automated tests, staging UI/API evidence, reviewer workflow evidence, negative authorization tests, appeal tests, load/failure tests and a rollback plan. Documentation or unit tests alone do not prove an operational protection.

Until these gates pass, do not claim that BELYBUZ has an integrated operational police/moderation system. Keep high-risk publication and LIVE capabilities disabled if adequate moderation, evidence, reviewer coverage or appeal infrastructure is unavailable. No merge, production deployment, remote migration, secret change or activation is authorized by this policy document.
