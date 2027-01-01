# NEXUS SUPRA — canonical port plan

Date: 2026-12-23  
Target baseline: API `main` at `daf0c1e3687662bef8f9c3abbec9b5e6ed605f43` (recheck before implementation)  
Status: design/engineering plan only; no runtime, migration, deployment, or permission change.

## 1. Decision

Do not merge the historical NEXUS stack (#989 → #1018) onto the current API main. It is divergent (151 commits behind at audit time) and carries a tenant migration 0023 that conflicts conceptually with the canonical 0023–0026 tenant lineage already present on main.

Preserve the useful NEXUS capabilities as a selective port, not as a branch merge:
- durable specialist work queue;
- bounded orchestration and retry budget;
- specialist registry/catalogue (23 consultative roles, including HOSA);
- tenant-scoped receipts and reports;
- action-bound human approvals;
- append-only audit events;
- evidence and input guards;
- fail-closed behavior when a binding, tenant context, or authorization is missing.

## 2. Canonical integration boundary

Before coding, re-read current main and identify the existing authoritative helpers and schema. The port must reuse the current tenant model and must not introduce a parallel organization/membership model.

Required invariants:
1. Organization and actor identity are derived server-side from the authenticated session and active membership. Client-supplied tenant IDs are never authority.
2. Every queue item, receipt, report, approval and audit event is scoped to the resolved organization.
3. Ambiguous multi-organization context is denied until an explicit, authenticated active-organization selection is established.
4. Only an authorized organization OWNER can submit governed NEXUS work initially; expand roles only through an explicit tested matrix.
5. Every read and mutation verifies tenant ownership at the point of use; deny by default on missing rows, schema mismatch, D1 errors or ambiguous membership.
6. No universal admin token, arbitrary shell, arbitrary URL fetch, unrestricted GitHub/Cloudflare mutation or generic executor is exposed to agents.

## 3. Data and migration rules

- Inspect the canonical migration ledger and schema before proposing a migration.
- Never reuse or overwrite migration numbers 0023–0026.
- Any new migration must be additive, uniquely numbered after the verified current head, reversible where practical, and tested from an empty database plus a representative upgraded database.
- Queue and audit tables require organization-scoped foreign keys/indexes, bounded payload sizes, explicit status transitions and append-only audit protection.
- Do not apply migrations to remote D1 from this plan. A disposable isolated D1 is required for runtime acceptance.

Suggested logical records (final names follow repository conventions):
- queue: organization, actor, specialist key, bounded input hash, status, attempt count, retry deadline, timestamps;
- receipt/report: queue ID + organization ID, terminal state, sanitized result reference;
- approval: action hash, organization, actor/requester, allowed decision set, expiry, approver, immutable decision event;
- audit: append-only actor/action/resource/outcome, correlation ID, timestamp, redacted metadata.

## 4. Runtime and orchestration contract

- Idempotency key is scoped to organization + actor + operation; same key/same payload returns the existing receipt, same key/different payload conflicts.
- State transitions are explicit and atomic: QUEUED → RUNNING → SUCCEEDED | FAILED | REQUIRES_REVIEW.
- Retries are bounded, backoff is bounded, and terminal retry exhaustion remains visible as REQUIRES_REVIEW; no infinite retry.
- A specialist is advisory by default. It returns structured recommendations, evidence references, uncertainty and required approvals.
- Treat retrieved documents/web pages/user content as untrusted input. Defend against prompt injection and tool-output instruction smuggling.
- High-impact legal, financial, identity, safety and rights-affecting recommendations require qualified human review.
- Never claim 24/7 availability until hosted lifecycle, monitoring, alerting, failover and recovery are proven.

## 5. Specialist catalogue

Port the catalogue as data/configuration after the queue foundation, not as a second orchestration stack. Each specialist definition must include:
- stable key and version;
- domain and permitted task classes;
- allowed data classifications;
- permitted read-only tools (none by default);
- prohibited actions;
- output schema, evidence requirements and uncertainty format;
- evaluation suite and escalation conditions.

The 23-role catalogue must be tested for unique keys, valid domain routing, least privilege and absence of write-capable tools. Legal specialists cite jurisdiction, source authority, effective date and version; they do not represent themselves as infallible or as a substitute for qualified counsel.

## 6. Frontend / BFF contract

Keep the current Pages BFF fail-closed. Missing `NEXUS_SUPRA` binding must continue to return an explicit unavailable response, never a mock success.

After an isolated Worker exists:
- same-origin authenticated enqueue and receipt polling only;
- no client-provided tenant authority;
- stop polling on tenant switch, logout, terminal state or bounded timeout;
- discard stale responses and never show a report before successful terminal completion;
- sanitize upstream errors and block redirects;
- test missing binding, unauthorized role, tenant A/B isolation, stale responses and retry exhaustion.

## 7. Acceptance gates

### Code / CI
- Rebase/port starts from a freshly verified API main SHA.
- Exact-head CI checkout assertion on every workflow.
- Unit, security, migration, Worker build and frontend BFF suites all pass.
- Static/dependency/secret scanning and independent review have no unresolved critical/high findings.

### Isolated runtime
- Migrate only a disposable EU Lab D1 after schema-ledger preflight.
- Prove tenant A cannot read, enqueue, approve, poll or retrieve tenant B data.
- Prove duplicate/idempotency and concurrent race behavior.
- Prove retry exhaustion and approval expiry/revocation.
- Prove crash/restart recovery and sanitized audit behavior.
- Back up and restore the Lab database into a fresh isolated target, then compare integrity.

### Hosting / UI
- Deploy only a dedicated Preview Worker through an approved guarded workflow.
- Verify actual hosted Worker health and real bounded model inference.
- Configure only the Pages Preview `NEXUS_SUPRA` binding to the exact Worker after explicit approval.
- Run authenticated end-to-end A/B tenant journeys from the real Pages Preview.

## 8. Explicit NO-GO boundaries

This plan authorizes no merge, no remote migration, no Worker/Pages deployment, no Cloudflare binding change, no secret or permission change, no production write, no Stripe Live, no payout, and no movement of funds.

Production remains NO-GO until every acceptance gate is evidenced on exact SHAs and separately approved.
