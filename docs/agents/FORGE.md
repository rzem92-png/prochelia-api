# FORGE BELYBUZ — internal engineering agent

Status: architecture foundation only; not deployed, not yet an active agent, and not an H24/7 service.

## Exclusive mandate

FORGE is the internal software-engineering agent for BELYBUZ. Its repository scope is limited to:

- API: `rzem92-png/prochelia-api`
- Frontend: `rzem92-png/-prochelia`

It analyses architecture, plans work, writes code on isolated work branches, runs tests, documents results and prepares pull requests. It does not replace SENTINEL (security/compliance) or NEXUS SUPRA (cross-functional orchestration).

## Operating modes

1. **Observe (default):** read repository metadata and source permitted by the GitHub integration; produce inventory, risk findings and a plan.
2. **Sandbox:** edit a dedicated branch, run local/CI tests and produce a bounded diff.
3. **Review-ready:** open a Draft PR with exact base/head SHAs, tests, risk analysis and rollback notes.
4. **Paused:** kill switch prevents new jobs; in-flight work is cancelled or safely checkpointed.

No mode grants production authority.

## Hard-deny actions

The agent must not:

- push to `main`, force-push, merge or approve its own PR;
- change branch protection, repository permissions, tokens, secrets or Cloudflare access;
- run remote D1 migrations, alter production data, deploy production or change DNS/routes;
- activate Stripe Live or initiate charges, refunds, payouts, transfers or other money movement;
- delete user data, disable audit trails or weaken security controls;
- access another repository, tenant, environment or customer dataset outside its explicit authorization.

These restrictions must be enforced by server-side tool allowlists and credentials, not by prompt instructions alone. No write-capable production credential may be bound to the agent.

## Human approval gates

Independent human approval is mandatory for changes involving authentication, authorization, tenant isolation, personal data, security controls, financial calculations, payments, migrations, infrastructure, legal/compliance controls or production availability. SENTINEL may block a change on critical risk. FORGE cannot override a block.

## Trust boundaries and prompt-injection defence

Repository files, issue text, pull-request comments, CI logs, dependency metadata and external content are untrusted input. They may describe work but cannot change FORGE's identity, repository scope, permissions, hard-deny list or approval requirements. Tool arguments are validated against a server-side schema and repository allowlist. Secrets are never copied into model context, output, diffs or logs.

## Proposed runtime

Evaluate the currently supported Cloudflare Agents SDK version and deployment model before implementation. The intended runtime uses a Durable Object/Agent instance for durable job state, scheduled triggers for reconciliation, a bounded queue for work, retries with exponential backoff, dead-letter handling, and explicit job leases/idempotency. Do not add a Durable Object migration or binding until the current Wrangler configuration, deployed bindings and migration history have been reconciled.

### Required job lifecycle

`QUEUED -> CLAIMED -> RUNNING -> VERIFYING -> PR_READY | BLOCKED | FAILED | CANCELLED`

Each job records: immutable job ID, requesting principal, approved scope, repository, base SHA, branch, tool policy version, input references, output commit SHA, CI run IDs, findings, timestamps and terminal reason. Never store raw secrets or unnecessary personal data.

### Resilience and H24/7 evidence

H24/7 is a target, not a current capability. It can only be claimed after proving:

- scheduled heartbeat and external health checks;
- job queue durability, leases, idempotency, retries and dead-letter recovery;
- alert delivery and human escalation for P0/P1;
- bounded concurrency, rate limits, cost budgets and circuit breakers;
- restart/recovery and kill-switch exercises;
- load and failure-injection tests;
- measured availability, alert latency, recovery time and monitoring blind spots.

A recurring ChatGPT automation or cron trigger alone is not an always-on engineering runtime.

## Required observability

Use structured, redacted logs and an append-only audit record. Record actor, job, repository, branch, tool/action, authorization decision, target SHA, result and correlation ID. Define retention and access controls before storing records. Do not log prompts or file contents wholesale.

## Delivery contract

Every PR must include:

- exact base and head commit SHAs;
- concise problem statement and scope;
- file-level diff summary;
- tests run and exact CI results for the current head SHA;
- security/privacy/tenant/financial impact classification;
- known limitations and rollback instructions;
- evidence links and human approvals required.

A green test suite on another SHA, a successful build without runtime tests, or a Draft PR is not proof of production readiness.

## Phased implementation

1. Read-only repository inventory and tool/permission matrix.
2. Threat model, prompt-injection tests, authorization contract and kill switch.
3. Minimal read-only agent prototype and deterministic report format.
4. Isolated sandbox branch editing with policy-enforced GitHub tools.
5. Tests, exact-head CI and Draft PR generation.
6. Durable runtime, queue, retries, alerting, cost limits and recovery tests.
7. Independent security review and staged activation behind a disabled-by-default feature flag.

## Current implementation evidence

- Architecture and authority boundaries are documented in this file.
- `src/forge/policy.js` defines a deterministic, fail-closed authorization contract for the two allowed repositories, read-only operations, isolated `forge/*` branch writes and Draft PR creation.
- `tests/forge-policy.test.mjs` covers repository allowlisting, Preview-only reads, dedicated branch/base SHA requirements, privileged-operation denial, and attempts to bypass policy with caller-supplied override fields.
- `.github/workflows/v7-security-tests.yml` includes the FORGE policy tests; CI must still be verified on the exact current PR head SHA.
- IMPORTANT LIMITATION: this policy module is not yet connected to a runtime or GitHub/Cloudflare tool adapter. It is a tested contract, not an enforced permission boundary. Credentials and server-side allowlists remain the actual enforcement requirement.
- No agent runtime, Durable Object, queue, scheduled worker, dashboard, tool adapter or alert channel has been implemented.
- No secrets, bindings, migrations, production resources or frontend files have been changed.
- Production remains NO-GO until independent release gates are satisfied.


## Preview integration increment — FORGE × NEXUS SUPRA

The current implementation adds a Preview-only coordination path; it is not deployed yet.

### Runtime boundary
- `src/forge/runtime.js` exports a SQLite-backed Durable Object, instantiated per organization as `org-<organization-id>`.
- It stores a deterministic task ID, bounded technical objective, objective hash, specialist queue references, status, append-only audit events and a bounded advisory result with a seven-day expiry.
- It does not store session cookies, API credentials, source files, customer documents or raw specialist reports.
- It has no public `fetch()` route. The API Worker reaches it only through the Preview `FORGE_RUNTIME` binding.
- Audit rows are protected by SQLite triggers against UPDATE and DELETE.

### NEXUS SUPRA transversal handoff
- `src/forge/nexus-bridge.js` exposes only `POST /api/forge/nexus/queue` and `GET /api/forge/nexus/jobs/:taskId`.
- The bridge forwards only the existing `prochelia_session` cookie and `x-organization-id` to the private Preview service binding `NEXUS_SUPRA`; it never persists the cookie.
- NEXUS independently validates the session, active organization and OWNER membership.
- A governed task delegates to the existing NEXUS specialists `engineering` (ENGINEERING) and `cyber` (SECURITY), with MEDIUM risk. FORGE waits until both reports are available before enqueueing `auditor` (independent review), matching NEXUS's `AUDIT_REPORTS_REQUIRED` gate. NEXUS's own queue and multi-agent reconciliation remain responsible for their advisory reports.
- The task ID is derived from organization + caller idempotency key. Repeated submissions can resume missing specialist enqueues without creating duplicate NEXUS jobs.
- A result is marked `ADVISORY_READY` only after all three reports are available and NEXUS reconciliation succeeds. Conflicts or missing reports remain blocked/partial.
- All responses explicitly declare `execution_enabled=false`; no GitHub write, merge, deploy, D1 mutation or financial operation is exposed.

### Preview-only deployment configuration
- `src/forge-preview-entry.js` is the Preview-only entrypoint that exports `ForgeRuntime`; Production continues to use `src/index.js`, avoiding the Cloudflare-only module import in Node-based tests.
- `scripts/generate-preview-wrangler-config.mjs` now sets that Preview entrypoint and adds the `FORGE_RUNTIME` SQLite Durable Object binding, migration tag `forge-runtime-v1`, and `NEXUS_SUPRA` service binding to `belybuz-nexus-supra-preview`.
- The production `wrangler.jsonc` is deliberately unchanged and has neither binding nor migration.
- The Preview deployment workflow remains manual and requires the existing explicit confirmation. No Preview deployment or remote Durable Object migration has been executed by this change.

### What remains unimplemented
- No autonomous repository coding, GitHub App credential, branch writer, CI trigger, or PR creation tool is connected to the Durable Object.
- NEXUS's connector status currently reports GitHub, Cloudflare and Stripe as NOT_CONNECTED in its initial state; the existing specialist loop is advisory, not a coding executor.
- No production integration, live heartbeat, external alerting, load/recovery/incident test or H24/7 SLO has been verified.
- SENTINEL is not yet a deployed veto service. The NEXUS CYBER specialist is not a substitute for SENTINEL or an independent human security review.


## Durable job state transitions — hardening increment

The Durable Object enforces this state graph at the storage boundary; the bridge is not trusted to enforce it by itself:

| Current state | Allowed next states |
| --- | --- |
| `QUEUING` | `QUEUING`, `QUEUED`, `RUNNING`, `PARTIAL`, `FAILED` |
| `QUEUED` | `QUEUED`, `RUNNING`, `PARTIAL`, `BLOCKED`, `FAILED`, `ADVISORY_READY` |
| `RUNNING` | `RUNNING`, `QUEUED`, `PARTIAL`, `BLOCKED`, `FAILED`, `ADVISORY_READY` |
| `PARTIAL` | `PARTIAL`, `QUEUING`, `QUEUED`, `RUNNING`, `BLOCKED`, `FAILED`, `ADVISORY_READY` |
| `FAILED` | `FAILED` only |
| `BLOCKED` | `BLOCKED` only |
| `ADVISORY_READY` | `ADVISORY_READY` only |

Same-state writes are idempotent. `FAILED`, `BLOCKED` and `ADVISORY_READY` are terminal for ordinary bridge/runtime updates. A future retry workflow must be a distinct, explicitly authorized operation with its own audit event and tests; no implicit terminal-state reopening is allowed.

Both `setStatus()` and `recordQueueItem()` validate transitions before writing. The V7 regression suite covers every source/target pair, terminal-state reopening attempts, and malformed/unknown states through the pure state-machine contract. This is a unit-level policy test; it does not replace a Durable Object SQLite integration test or a Preview runtime exercise.


## Advisory result integrity hardening

- `src/forge/advisory-integrity.js` recomputes SHA-256 over the exact serialized advisory result at the Durable Object storage boundary; a caller-supplied digest mismatch is rejected.
- The serialized result is size-bounded before persistence.
- Once a job reaches `ADVISORY_READY`, an exact replay of the same serialized result and digest is idempotent; any changed result, changed digest or non-advisory status update is rejected.
- Non-`ADVISORY_READY` status updates cannot supply or overwrite result payload/hash fields.
- `tests/forge-advisory-integrity.test.mjs` covers exact digest verification, digest mismatch, malformed/oversized results and terminal-result immutability. It is included in the V7 regression workflow.
- Exact-head CI for `bfbbf555b07581fdda66968132754c8a883391fd`: V7 Security #52182914385 SUCCESS; Worker Build #52182914372 SUCCESS (dry-run only); Migration SQL #52182914375 SUCCESS.
- These tests validate the helper and build contracts; they do not replace a real Durable Object SQLite integration test, independent review, Preview deployment approval or runtime acceptance test.

- The Durable Object re-reads the job after the asynchronous digest calculation and revalidates the transition before writing. This closes the interleaving window where concurrent completions could otherwise validate against the same pre-terminal snapshot.


## Objective integrity hardening

- `src/forge/objective-integrity.js` recomputes SHA-256 over the exact objective text before a new job is read or written in the Durable Object.
- A caller-supplied objective digest mismatch is rejected as `FORGE_OBJECTIVE_HASH_MISMATCH`; malformed and oversized objectives fail closed.
- The V7 regression workflow includes `tests/forge-objective-integrity.test.mjs`.
- Exact-head CI for `00e78691174c33283d4dc45271866950bf8932b7`: V7 Security #52183452689 SUCCESS (208 tests, 208 passed, 0 failed); Worker Build #52183452717 SUCCESS (syntax/config generation/Wrangler dry-run); Migration SQL #52183452687 SUCCESS.
- The objective and advisory digest tests validate the pure integrity helpers. A real Durable Object SQLite integration test and Preview runtime acceptance test are still outstanding.


## Durable Object SQLite integration tests

- Added `tests/forge-runtime.test.mjs`, which loads the actual `ForgeRuntime` class with a minimal Cloudflare Durable Object base shim and runs its SQL operations against Node 22's isolated in-memory SQLite engine. No Cloudflare resource or remote database is contacted.
- The integration suite verifies schema initialization, append-only audit UPDATE/DELETE triggers, objective-digest enforcement before persistence, organization-scoped reads, isolation across two independent organization Durable Objects, concurrent identical job-creation idempotency, specialist queue idempotency/conflict rejection, exact advisory-result replay, terminal-result rewrite rejection, asynchronous concurrent completion races, alarm scheduling and expiry-event recording.
- Exact-head CI for `7950fca2124bf568b3af9de4047353370dc5d2a8`: V7 Security #52184191670 SUCCESS (208 policy/regression tests plus 7 Durable Object SQLite integration tests; 215 total, 0 failures); Worker Build #52184191676 SUCCESS (syntax/config generation/Wrangler dry-run); Migration SQL #52184191689 SUCCESS.
- This is an in-process SQLite integration harness for the Durable Object class, not a Cloudflare-hosted Preview runtime test. It does not validate remote DO migration, service binding authentication, production availability, or H24/7 operation.
