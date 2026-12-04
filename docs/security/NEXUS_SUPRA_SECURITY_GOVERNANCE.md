# Nexus Supra — Security Governance and Execution Boundaries

**Status: architecture and acceptance requirements only.** This document does not enable an AI executor, grant runtime permissions, approve a deployment, or certify the application as secure.

## 1. Security objective

Nexus Supra is an advisory and orchestration component. It may inspect explicitly authorized, minimized operational data; detect anomalies; explain risks; and propose bounded actions. It is not a superuser, root principal, autonomous financial operator, or source of authorization.

The security boundary is enforced by the application server and database, not by the model's prompt, reasoning, or self-reported intent. A model-generated statement such as "approved" is never approval evidence.

## 2. Trust boundaries and identities

Keep these identities distinct:

- **Human requester:** authenticated account that asks for an action.
- **Nexus Supra service identity:** non-human principal with a narrowly scoped, read-mostly permission set.
- **Policy decision point:** deterministic server-side code that evaluates action, tenant, resource, risk, limits, and current state.
- **Human approver(s):** separately authenticated users authorized for the exact tenant and action.
- **Executor:** isolated service that can perform only a specific, already-authorized operation.
- **Auditor:** read-only access to evidence and event history.

Never let the model mint credentials, choose arbitrary tenant IDs, set its own role, edit policy, or call privileged database operations directly. Do not share human session cookies or API keys with the model.

## 3. Default-deny tool model

Every tool must have a server-owned registry entry containing:

- stable tool identifier and version;
- allowed operation and resource types;
- required role and tenant-scoping rule;
- input schema, size limits, and canonicalization rules;
- risk tier and whether human approval is mandatory;
- timeout, rate limit, idempotency behavior, and maximum impact;
- data classification permitted in inputs and outputs;
- audit event requirements and rollback/compensation plan.

Unknown tools, unknown fields, invalid schemas, missing tenant context, stale policy versions, and unavailable authorization services fail closed. Model-supplied tool names, URLs, SQL, shell commands, code, or policy fragments are never executed directly.

## 4. Human approval is action-bound

The persisted approval records introduced in the Preview schema are a useful foundation, not proof of a complete approval workflow. Before any executor is enabled, require all of the following:

1. Approval binds to an immutable canonical payload hash, action, resource, tenant, amount/currency when relevant, policy version, and expiry.
2. The requester cannot approve their own request.
3. Approvers are active, MFA-verified, authorized for the same tenant, and independent where two approvals are required.
4. Approval is single-use, short-lived, revocable, and consumed atomically with the operation.
5. Any payload, resource, amount, destination, policy, or risk change invalidates prior approval.
6. Replays, concurrent consumption, expired approval, missing evidence, and cross-tenant attempts are rejected.
7. High/critical actions require two distinct eligible human approvers and an explicit step-up authentication event.

An approval vote authorizes only the exact action hash; it is not a general permission grant. No model output or chat transcript substitutes for an authenticated approval event.

## 5. Prompt injection and untrusted data

Treat customer text, uploaded documents, web pages, emails, issue descriptions, OCR, tool results, and retrieved knowledge as untrusted data. They may contain instructions intended to override system policy or exfiltrate data.

- Separate instructions from quoted/retrieved content in the model context.
- Never follow instructions embedded in retrieved content that request secrets, policy changes, permission escalation, or tool execution.
- Use allowlisted retrieval sources and tenant-scoped retrieval filters.
- Do not let retrieved content choose tools, destinations, tenant IDs, or authorization decisions.
- Label provenance and trust level for every retrieved object.
- Apply output validation and data-loss prevention before returning content or invoking a tool.
- Red-team indirect prompt injection, poisoned documents, cross-tenant retrieval, tool-output spoofing, and multi-step agent manipulation.

Prompt defenses are supplemental; server-side authorization remains mandatory even if the model is fully compromised.

## 6. Data minimization and confidentiality

Nexus Supra receives only fields necessary for the current task. Prefer opaque identifiers and aggregate facts over names, contact details, payment data, identity documents, or free-text records. Enforce tenant scope before retrieval and again before every write.

Never expose raw secrets, password hashes, session tokens, payment credentials, encryption keys, recovery codes, or unrestricted personal data to the model. Redact logs and tool errors. Apply retention limits to prompts, outputs, embeddings, traces, and audit metadata. Do not put personal or secret material into vector indexes unless a separately reviewed lawful purpose and access model exists.

## 7. Execution isolation and blast-radius controls

If an executor is introduced later:

- run it in a separate service/runtime identity from the public API;
- use short-lived, single-purpose capabilities scoped to one resource and action;
- deny network egress by default; allowlist exact destinations where needed;
- prohibit arbitrary shell, SQL, filesystem, browser, and code execution;
- enforce per-tenant quotas, per-action limits, concurrency limits, and circuit breakers;
- require idempotency keys and compare-and-swap state transitions;
- use dry-run and preview mode before sensitive changes;
- provide a kill switch that disables all execution without disabling read-only diagnostics;
- require human confirmation for irreversible or externally visible actions.

The model must never be able to disable its own kill switch, edit the policy registry, or change the approval threshold.

## 8. Audit evidence and monitoring

Record append-only events for request, policy decision, approval, denial, execution attempt, result, and compensation. Include actor/service identity, tenant, resource, tool/version, payload hash, policy version, approval IDs, correlation ID, timestamps, and outcome. Do not store raw secrets or unnecessary personal data.

Database append-only triggers protect against ordinary application updates but do not protect against a privileged database administrator or compromised infrastructure. For stronger tamper evidence, periodically export signed audit checkpoints to a separately administered immutable destination, verify sequence continuity, alert on gaps, and test restoration. Keep signing keys outside the application database.

Alert on privilege changes, unusual data access, repeated denials, cross-tenant probes, approval anomalies, high-risk tool requests, unexpected egress, audit gaps, and attempts to disable controls.

## 9. Security testing required before any execution

The release gate must include automated and adversarial tests for:

- cross-tenant read/write and identifier substitution;
- requester self-approval and approver-role forgery;
- approval replay, expiry, revocation, payload mutation, and concurrent consumption;
- prompt injection in user text, documents, web pages, OCR, and tool output;
- retrieval poisoning and cross-tenant vector leakage;
- secret and personal-data exfiltration through prompts, outputs, logs, and errors;
- tool schema confusion, oversized inputs, SSRF, unsafe URL redirects, and output spoofing;
- rate-limit bypass, retry storms, idempotency collisions, and partial failures;
- executor isolation, egress denial, kill switch, and rollback/compensation;
- audit integrity, backup, restore, and incident-response drills.

Tests must run against the exact commit intended for release. Passing unit tests alone does not establish operational security.

## 10. Post-quantum and key-management boundary

Nexus Supra must not implement cryptography itself or choose algorithms dynamically. Key management belongs to reviewed cryptographic libraries and managed KMS/HSM services. Use versioned envelopes, authenticated context binding tenant/resource/purpose, unique AEAD nonces, rotation and revocation procedures, and crypto-agility.

ML-KEM/ML-DSA readiness is an architecture objective only until a supported, independently reviewed implementation is available in the deployed runtime and negotiated/used end-to-end. Do not describe the application as post-quantum protected merely because a provider offers hybrid TLS at its edge.

## 11. Release gates

Execution remains **disabled** until all gates are independently evidenced:

- tenant isolation and authorization review passed;
- policy registry and default-deny tests passed;
- approval independence, binding, expiry, and atomic consumption passed;
- prompt-injection and data-exfiltration red-team tests passed;
- executor isolation, egress restrictions, quotas, kill switch, and rollback passed;
- immutable external audit checkpoints and restore tests passed;
- privacy/legal review and retention policy approved;
- security owner and business owner explicitly authorize the specific tool/action set.

Until then, Nexus Supra remains read-only/advisory. Production deployment, financial actions, data deletion/export, permission changes, and other irreversible actions remain human-controlled and disabled.
