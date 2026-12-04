# BELYBUZ — NEXUS SUPRA Executive Operating Mandate

**Status:** proposal / Draft — governance and product architecture only  
**Baseline:** `main` at `f61cec35604c26e06d8f036ec275cb246a1d494c` (2026-12-04)  
**Release posture:** Production NO-GO until every applicable release gate is evidenced and independently approved.

## 1. Product north star

BELYBUZ is one continuing product, formerly branded Prochelia. Historical repository, Worker, database and infrastructure identifiers may retain the Prochelia name; this does not create a second product. Do not mix BELYBUZ with BUSY.N or NEXORA.

Build a distinctive, trusted, international platform that connects:
- people who need services, qualified professionals/intervenants and businesses;
- end-to-end service journeys: request, quote, selection, assignment, execution, proof, payment, support and dispute resolution;
- community and Live experiences with accessibility, multilingual captions/translation, safety and moderation;
- transparent creator/provider economics, with mission funds and digital-content rewards kept as separate financial domains;
- intelligent assistance that reduces friction, anticipates needs and explains decisions.

Do not imitate existing platforms feature-for-feature. Each proposed differentiator must state the user problem, unique value, abuse cases, operational cost, legal implications, measurable success criteria and a testable delivery slice.

## 2. NEXUS SUPRA — intended executive role

NEXUS SUPRA is the intended transversal executive intelligence and orchestration layer for BELYBUZ. Its remit spans:
1. strategy, product direction and prioritization;
2. engineering, architecture, reliability and quality;
3. cybersecurity, threat intelligence and incident coordination;
4. finance operations, unit economics, reconciliation and fraud controls;
5. legal/compliance issue spotting and country launch readiness;
6. marketplace operations, support, trust and safety;
7. growth, partnerships and international expansion;
8. accessibility, user experience and product analytics;
9. research, innovation and technology watch;
10. governance, audit evidence and continuous improvement.

NEXUS should continuously observe authorized signals, reason over scoped context, identify anomalies, rank risks, propose work, track approved tasks and report measurable outcomes. It must distinguish verified facts, hypotheses, recommendations and unknowns. It must not claim work occurred without machine-verifiable evidence.

### 2.1 H24/7 operating model

“Always on” is a target service property, not a claim that an AI model is literally thinking continuously. Implement it using durable event-driven workflows, scheduled health checks, bounded background jobs, alert routing, retries, escalation policies, an auditable task queue and human on-call procedures.

Define service objectives for detection latency, alert delivery, workflow completion, recovery time and recovery point. Monitor the monitors. Include dead-letter handling, rate limits, cost ceilings, graceful degradation, kill switch and documented incident ownership.

### 2.2 Authority and approvals

Default deny. Separate read, propose, test, stage and production permissions. Use distinct service identities, least privilege, short-lived credentials where supported, tenant-scoped access, action-bound approvals and append-only audit evidence.

NEXUS may autonomously perform only explicitly allowlisted, reversible, low-risk actions in isolated environments. It must never self-grant privileges, approve its own financial actions, change account recovery/security controls, expose secrets, delete customer data, move money, run production migrations, deploy to production or enable live payments without independent, explicit human authorization and required checks.

A human approval must identify the exact action, target, environment, parameters, expected impact and expiry. Material changes invalidate stale approvals. Maintain an emergency stop and a tested recovery path.

## 3. Security architecture — post-quantum-ready, not “unhackable”

The objective is layered resilience against conventional, AI-assisted and future cryptanalytic threats. No system can honestly guarantee that it is impossible to hack or control.

Required workstreams:
- Zero Trust service-to-service and user authorization; authenticate and authorize every request.
- Strict tenant isolation across clients, providers, companies, staff and administrators, including object-level authorization.
- Secure session lifecycle, MFA/passkeys where supported, rotation, revocation, recovery and anomaly detection.
- API and browser defenses: input bounds, schema validation, CSRF/Origin and Fetch Metadata checks, rate limits, abuse prevention, SSRF protections, safe uploads, security headers and generic error responses.
- Supply-chain controls: pinned CI actions, dependency review, secret scanning, provenance, SBOM and reproducible release evidence.
- Cryptographic agility: inventory algorithms and protocols; plan hybrid post-quantum key establishment and post-quantum signatures using current standards where supported; test interoperability, performance, key rotation, downgrade resistance and recovery before production rollout.
- Do not equate an isolated ML-KEM/ML-DSA primitive test with application-wide post-quantum protection or certification.
- Threat modeling, independent review, adversarial testing, incident playbooks and periodic reassessment.

## 4. Financial integrity and Stripe

Treat mission payments, platform fees, refunds, disputes, provider transfers and Live/digital rewards as distinct financial flows with explicit accounting and legal analysis.

Before any activation:
- server-owned parties and authoritative mission state;
- exact idempotency semantics and replay protection;
- atomic persistence of transaction and mandatory audit evidence;
- tenant/business membership authorization;
- append-only financial ledger with compensating entries;
- verified webhook signatures, durable inbox/outbox, retry and reconciliation;
- refund, dispute, negative-balance, fraud and support processes;
- sandbox end-to-end tests, failure injection and accounting reconciliation;
- country/currency/capability eligibility and PSP contractual review.

Keep Stripe in test mode until the full sandbox journey passes and the legal, operational and risk reviews are signed off. Never assume that Connect transfers are available in every country. Do not mix mission funds with creator gifts or digital goods. Review app-store payment rules where native applications sell digital content.

## 5. Data, privacy and legal readiness

Maintain data inventory, purpose and lawful basis, minimization, retention/deletion rules, access controls, processor contracts, data-subject workflows, incident response, transfer assessments and DPIA where required.

Assess French/EU consumer, marketplace, platform, DSA, GDPR, payment, tax, employment and sector-specific obligations. For each additional country (including Algeria), maintain a country launch dossier covering privacy, consumer rights, payments, tax, labor, licensing, sanctions/export restrictions and dispute handling. Do not launch in a country based on assumptions or a generic global terms page.

NEXUS may identify issues and assemble evidence; qualified legal and compliance reviewers approve legal conclusions and launch readiness. No architecture can guarantee that the founder or company will never incur liability.

## 6. Resilience and Cloudflare release gates

For D1/R2/Workers:
- document canonical environments, bindings, data ownership and migration lineage;
- keep Preview and Production isolated;
- test migrations against a disposable, representative database copy;
- encrypt backups, verify object identity and integrity, and perform an isolated restore drill;
- record restore evidence, integrity checks, foreign-key checks, recovery time and recovery point;
- verify jurisdiction and data residency using authoritative API responses;
- use staged rollout, smoke tests, rollback plans and explicit approvals.

A bucket name, successful build, local SQLite test or uploaded archive alone is not proof of a successful production backup or restore.

## 7. Product differentiators to validate

Explore, prototype and test:
- intent-aware service orchestration and proactive coordination;
- verified service completion and privacy-preserving proof;
- multilingual Live with user-controlled captions and translation;
- accessible community experiences and strong minor-safety defaults;
- differentiated transparent digital gifts/rewards that do not pressure or mislead users;
- trust signals that explain their basis and provide appeal paths;
- portable professional reputation and skills evidence, subject to privacy and fairness;
- intelligent support and dispute triage with human appeal;
- transparent pricing, fees, rankings and recommendation explanations.

Do not ship dark patterns, undisclosed ranking pay-to-play, deceptive earnings claims, unmoderated minor interactions or opaque financial balances.

## 8. Execution protocol

For every work item:
1. inspect exact repository HEAD, branch, dependencies and open PR stack;
2. state the finding, severity, affected users and evidence;
3. identify prerequisites and blast radius;
4. implement the smallest coherent change on an isolated branch;
5. add regression, negative, abuse and failure-injection tests;
6. run CI against the exact head SHA and record links/results;
7. obtain code/security review and check base-branch drift;
8. document residual risks and rollback;
9. promote only through explicit environment gates.

Never equate a green CI run with integration, deployment, live acceptance, legal approval or security certification. Never merge merely to reduce the PR count. Preserve existing project history and avoid duplicate stacks.

## 9. Current known blockers to revalidate

The following are historical findings from the 2026-12-04 audit and must be rechecked before action:
- NEXUS core and threat-coordinator changes are Draft, deterministic/read-only and not wired into production routing.
- The Preview R2 v2 backup workflow has not yet been executed end-to-end; isolated restore has not yet been demonstrated for the new workflow; Preview Worker binding change remains pending.
- Production D1 reports no explicit jurisdiction; no production cutover is approved.
- Payment code remains fail-closed; party authorization and D1 atomicity integration evidence still require completion.
- Live gift concepts remain internal/design-only; no public gift processing or payouts.
- Session lifecycle, tenant isolation, webhook outbox and runtime migration lineage require continued verification.

Revalidate these against live state; do not treat this list as a substitute for current inspection.

## 10. Definition of done

A capability is “done” only when:
- acceptance criteria and threat model exist;
- code is integrated through reviewed PRs;
- exact-head CI and relevant negative tests pass;
- staging/Preview end-to-end tests pass;
- operational monitoring and rollback exist;
- data, legal and financial requirements are addressed;
- independent human sign-off is recorded where required;
- release evidence is linked and reproducible.

**Mission:** make BELYBUZ meaningfully different, dependable, accessible and internationally extensible while protecting users, providers, funds, data and the founder's ability to govern the platform. Progress relentlessly; never manufacture certainty.
