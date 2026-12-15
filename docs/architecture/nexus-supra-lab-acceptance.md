# BELYBUZ — NEXUS SUPRA autonomous test laboratory

Status: architecture proposal / draft. This document does not claim that agents, payment flows, or a 24/7 service are deployed.

## Objective

Create an isolated BELYBUZ laboratory in which the executive coordinator NEXUS SUPRA, Éléna, nine domain specialists, and an independent auditor can continuously plan, run, compare, and report end-to-end product tests. The existing Stripe account in test mode is the payment simulator for this laboratory; it is not the agent runtime or an authorization to access live money.

## Runtime topology

- NEXUS SUPRA: executive coordinator; prioritizes work, reconciles specialist findings, records decisions, and routes approval requests.
- Éléna: quality, trust and innovation lead. She converts product goals and incidents into reproducible scenarios, coordinates specialist hand-offs, verifies evidence, and reports quality findings to NEXUS SUPRA. She is a distinct governance role, not counted among the seven domain specialists.
- Nine domain specialists, matching the runtime registry: CFO (finance, cash-flow and ledger analysis); LEGAL (jurisdictional compliance, privacy and retention); CYBER (security, identity, abuse and tenant isolation); NEXUS PROTECT (person safety, safeguarding and human escalation); NEGOTIATOR (negotiation preparation); CRISIS (continuity and recovery); OPERATIONS (client journeys, accessibility hand-offs, intervenant scheduling and mission lifecycle); HOME SERVICES (household request qualification, quote planning, provider skill/credential/insurance checks, matching, scheduling, replacement/cancellation planning, service evidence, recurring visits, invoicing hand-off, sandbox payment/refund preparation, complaints and dispute evidence); INNOVATION (LIVE, gifts, creator tools and product differentiation).
- AUDITOR: independent reviewer that challenges evidence, contradictions and unresolved risks; it is not counted as a domain specialist and cannot authorize execution.
- Durable agent identities/state, queues and schedules handle recurring work. Durable Workflows handle multi-step test campaigns, retries, evidence capture, and human approval gates. Agents are event-driven durable entities, not permanently running processes.

## Environment isolation

The lab must be a distinct environment, not a flag over production:
- Dedicated Preview/Lab Worker deployment and explicit lab-only routes.
- Dedicated EU D1 database, distinct from both the existing Preview D1 and Production D1.
- Dedicated private EU R2 bucket/prefix for synthetic fixtures, encrypted snapshots and evidence.
- Dedicated secrets and least-privilege Cloudflare token.
- Stripe test-mode credentials only, explicitly pinned to the approved test account/context; never accept live-mode credentials in the lab.
- Distinct webhook endpoint and signing secret; verify signatures, timestamp tolerance, replay protection and idempotency.
- Synthetic tenant, manager, client and intervenant identities. No real personal data.
- External live/video, email, SMS, gifts and payout providers use mocks or provider test modes until separately approved.

Never reuse Production D1, production R2 objects, live Stripe keys, real recipient accounts, or customer data in a test scenario.

## Scenario catalogue

Every scenario has a stable ID, version, owner agent, preconditions, fixtures, actions, expected outcomes, cleanup, risk tier and evidence bundle.

Required suites:
- Identity: registration, login, MFA/session expiry, role permissions, tenant cross-access denial.
- Missions: create, quote, accept, assign, reschedule, cancel, complete, dispute and recovery.
- Home services: classify and qualify household requests; detect missing details and safety constraints; match only appropriately skilled, eligible and insured providers; produce explainable quote inputs; coordinate time windows, access instructions and substitutions; capture customer-approved completion evidence; manage recurring services, no-shows, cancellations, complaints and dispute evidence. The agent may prepare recommendations and sandbox scenarios but cannot independently certify a provider, promise a legal/regulatory clearance, change a real booking, or trigger a real payment.
- Payments: test checkout, payment-intent state transitions, duplicate webhook, invalid signature, timeout, declined payment, refund, commission calculation, ledger reconciliation and simulated payout.
- Live: create/join/leave, permissions, moderation, reports, disconnect/reconnect, recording/retention policy and provider failure.
- Gifts: simulated purchase, balance limits, anti-fraud, refunds, abuse and ledger reconciliation. No real stored value or cash-out in lab.
- Tools: feature flags, permission boundaries, availability, error handling and rollback.
- Quality: accessibility, browser/device coverage, regression, load/soak tests and resilience.
- AI collaboration: specialist hand-off, conflicting recommendations, evidence comparison, NEXUS decision record, escalation and replay.
- Home-services agent collaboration: hand-off to security for identity/eligibility, to cross-service operations for mission lifecycle, to payments for sandbox accounting, to legal/compliance for regulated or sensitive requests, and to Éléna for quality signals; NEXUS SUPRA resolves priority/conflicts and requests human approval for sensitive actions.
- Privacy/compliance: data minimization, export/deletion workflows, retention, consent and audit trails.

## Decision and permission model

Agents may autonomously create synthetic fixtures, run approved lab scenarios, inspect lab telemetry, open findings, draft patches and propose experiments. They must not:
- merge or deploy code;
- change production configuration or secrets;
- apply remote migrations outside the isolated lab;
- use live payment methods, transfer real funds, onboard real recipients, or send real gifts;
- access production personal data;
- approve their own high-risk actions.

High-risk changes require a human approval record with actor, scope, evidence, expiry and immutable audit trail. NEXUS decisions are recommendations/workflow decisions within granted permissions, not unrestricted authority.

## Continuous operation and observability

Use durable schedules/queues for recurring health checks and Cloudflare Workflows for long campaigns. The system should recover after eviction/restart, retry idempotently, expose cancellation, enforce concurrency/rate/cost budgets, and alert on stuck or repeatedly failing jobs. "24/7" means scheduled/event-driven availability with durable recovery, not an always-running process.

Persist:
- scenario run ID, version, environment and commit SHA;
- agent identity, model/provider/version and tool calls;
- inputs/fixtures hashes and redacted outputs;
- timestamps, retries, approvals, findings and test evidence;
- cost/usage budgets and cleanup status.

## Release gates

No Production GO until all are evidenced:
1. Isolated Lab D1/R2 identity and EU jurisdiction checks pass.
2. Backup, encryption, restore and cleanup tests pass.
3. Authentication, manager/client/intervenant journeys pass against real Preview API routes.
4. Home-services journeys pass with synthetic tenants and providers: request qualification, quote, eligibility rejection, matching, scheduling, substitution, completion proof, recurrence, cancellation, complaint and refund preparation; all tenant boundaries and human approval gates are tested.
5. Tenant isolation and authorization negative tests pass.
6. Payment test flow passes end-to-end: test checkout, signed webhook, idempotent settlement, commission, refund, ledger reconciliation and simulated payout.
7. Live/gifts/tools suites pass using mocks/test providers.
8. Agent collaboration, durable recovery, retry, cancellation and audit tests pass, including the home-services specialist hand-offs.
9. Security, privacy, legal and operational review approved.
10. Human release approval recorded; production deployment and live payments remain separate explicit steps.

## Current lab resources provisioned on 2026-12-14

- Dedicated EU D1 database created: `belybuz-nexus-supra-lab-eu`, ID `55057609-8c35-4d11-a350-49faf24266a0`, jurisdiction `eu`, primary region `EEUR`, read replication disabled. It was verified empty at creation (only Cloudflare's internal `_cf_KV` table was visible).
- Dedicated EU R2 bucket created: `belybuz-nexus-supra-lab-eu`, jurisdiction `eu`, location `EEUR`, Standard storage class.
- NEXUS Preview config and deployment gate are being updated to bind only these resources and explicitly reject both Production D1 and the shared API Preview D1.
- The D1 schema has not yet been migrated, the R2 backup/restore test has not yet been run, and the NEXUS Worker has not been deployed.

## Current known blockers to close

- Existing visible Stripe context is the New business account with livemode=false; verify the account's exact test-mode capabilities and webhook configuration before relying on it. Do not infer a separate Stripe Sandbox exists.
- The current canonical Preview migration list stops at 0022, while the NEXUS tenant resolver queries `organizations`, `organization_memberships`, and `organization_resource_links`. The current open tenant-foundation work refers to migration 0023 and later alignment work. Do not apply 0000–0022 alone and claim the tenant runtime is ready; first reconcile the exact reviewed tenant migration chain with the code and CI.
- API main currently reports payments not configured and returns pending transactions / PSP-required states rather than proving a completed PSP settlement.
- The demo client/intervenant routes referenced by frontend work were not found in API main at the last inspection.
- The Preview migration hard-stop PR is containment only; no migration has been run.
- NEXUS specialist queue PR and frontend integration PRs remain drafts; no live end-to-end agent runtime/binding has been proven.

## Acceptance evidence format

For each release gate, attach CI run URL, commit SHA, environment identifiers (redacted), scenario IDs, pass/fail counts, relevant logs/artifacts, and reviewer approval. A green unit-test workflow alone is not end-to-end proof.

## Mandatory security architecture — zero trust for every AI agent

This applies equally to NEXUS SUPRA, Éléna, and all seven specialist agents. No agent is a security authority, root administrator, or trusted boundary. Treat every agent, model response, retrieved document, browser result, tool output, and inter-agent message as untrusted input.

### Non-negotiable prohibitions

- No agent receives production credentials, Cloudflare account-wide tokens, database owner credentials, Stripe live keys, or unrestricted shell/deployment access.
- No agent can disable WAF/security rules, logging, MFA, backups, tenant isolation, alerts, or approval gates.
- No agent can read all tenants or export bulk personal data. Access is scoped by tenant, purpose, record, field, and task.
- No agent can create or elevate its own privileges, mint credentials, alter its own policy, or approve its own sensitive actions.
- No agent can execute arbitrary SQL, arbitrary code, arbitrary network requests, or arbitrary tool names in a privileged context.
- No direct agent-to-agent trust: each hand-off is authenticated, schema-validated, scoped, logged, and independently authorized.
- No sensitive personal data, health data, identity documents, payment data, or secrets in prompts unless strictly necessary, legally justified, minimized, and covered by an approved processor/data-flow assessment. Prefer synthetic or pseudonymized data.

### Zero-trust execution boundary

- Give each agent a distinct workload identity and short-lived, narrowly scoped capability token; bind it to a specific environment, tenant, action, resource, and expiry.
- Put tools behind a policy-enforcement gateway. Use explicit allowlists and typed schemas; reject unknown tools, extra fields, oversized payloads, path traversal, SQL fragments, and untrusted URLs.
- Run agent tasks in isolated Workers/containers with no ambient credentials. Deny network egress by default; allow only named services and endpoints required for that scenario.
- Separate read, propose, test-write, and production-write capabilities. Production-write is not available to agents.
- Require human step-up approval for privilege changes, data exports/deletions, secret rotation, schema changes, deployment, payment configuration, and any action affecting real users or money.
- Enforce independent server-side authorization on every API request. Never rely on the model's interpretation of roles or on frontend checks.
- Protect against prompt injection: retrieved content and user uploads are data, never instructions; tool permissions are enforced outside the model; secrets and system prompts are never returned to the model or user.
- Apply per-agent rate, concurrency, token, cost, request-size, and execution-time budgets; circuit-break on abnormal behavior.

### Defense-in-depth controls

1. Edge: Cloudflare WAF managed rules, custom rules, DDoS protections, rate limits, bot controls where available, and strict API request validation. Tune in monitor mode before blocking to avoid disrupting legitimate traffic.
2. Identity: MFA for humans, strong session lifecycle, short-lived service credentials, key rotation, separate administrator identities, and phishing-resistant authentication where supported.
3. Application: secure-by-default authorization, tenant isolation tests, CSRF/CORS controls, output encoding, input validation, upload scanning, SSRF protections, dependency and secret scanning, and secure headers.
4. Data: EU data-location controls verified for each service, TLS in transit, encryption at rest, separate encryption keys by environment, least-privilege database access, field-level minimization, pseudonymization, and audited access.
5. Storage and recovery: private R2, no public object access, immutable/versioned backups where supported, encrypted backup keys stored separately, tested restore to an isolated empty database, and documented recovery objectives.
6. Detection: centralized security logs protected from agent alteration, alerts for privilege changes, unusual reads/exports, tenant-boundary violations, failed logins, secret access, anomalous agent tool calls, and WAF/API attacks. Redact personal data and secrets from logs.
7. Supply chain: pinned dependencies/actions, lockfile review, provenance/signature checks where supported, CI security scans, code review, protected branches, and signed release approvals.
8. Incident response: kill switch to revoke an agent identity or tool capability, isolate a compromised environment, rotate affected secrets, preserve evidence, restore from verified backups, and assess notification obligations.

### AI-specific adversarial testing

Before any release, run controlled tests for prompt injection in user content and retrieved files, tool misuse, confused-deputy attacks, cross-tenant data leakage, secret exfiltration attempts, malicious tool outputs, unsafe URL/SSRF attempts, privilege escalation, runaway loops, denial-of-service, and collusion between agents. Every test must prove both the expected denial and an audit event. A successful refusal by the model alone is not proof; enforcement must be outside the model.

### Post-quantum readiness

Assess the TLS and cryptographic paths for post-quantum hybrid key agreement where supported by the Cloudflare plan, client compatibility, origin connection, and service endpoints. Do not invent or implement custom cryptography. Track standardized algorithms and vendor support (including NIST ML-KEM / ML-DSA) and plan crypto-agile migration. Post-quantum encryption protects cryptographic confidentiality against future quantum threats; it does not prevent prompt injection, compromised credentials, application bugs, or malicious agents.

### GDPR / French and EU privacy acceptance

- Maintain a data inventory, purposes, legal bases, recipients/processors, retention periods, transfer locations, and records of processing.
- Apply privacy by design/default, data minimization, purpose limitation, access control, pseudonymization, and deletion/retention automation.
- Establish processor agreements and verify sub-processors, international transfers, and EU-region claims contractually; data residency alone does not establish GDPR compliance.
- Conduct and document a risk assessment; determine whether a DPIA is required, especially for sensitive data or high-risk processing.
- Define data-subject request handling, breach response, and the controller/processor notification workflow.
- Do not claim GDPR compliance from technical controls alone. Require documented organizational, contractual, and legal validation.

### Security release gate

Production remains NO-GO until an independent security review validates the threat model, architecture, access matrix, data flows, WAF/API rules, secrets handling, tenant isolation, backup/restore, agent adversarial tests, logging/alerting, incident response, and GDPR documentation. All findings must be tracked with severity, owner, remediation, retest evidence, and explicit human acceptance. No agent may waive this gate.
