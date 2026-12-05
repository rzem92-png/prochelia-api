# NEXUS SUPRA — runtime initial (BELYBUZ)

Date: 2026-12-05

This document describes the first deployable runtime tranche. The canonical
cross-functional governance and authority model remains PR #835; this file
records what this code actually implements.

## Runtime

- Cloudflare Agents SDK `agents@0.35.0`.
- Worker entrypoint: `src/nexus-entry.js`; the Node-testable API module remains `src/index.js` and does not import the Cloudflare runtime.
- Durable Object class: `NexusSupraAgent`.
- Binding: `NexusSupra`.
- Instance name: `executive`.
- Route: `GET /agents/nexus-supra/executive/status` (or the base
  `/agents/nexus-supra/executive`).
- SQLite-backed Agent state, with an hourly Worker Cron that wakes the named
  Durable Object and invokes its read-only heartbeat endpoint.
- Production and Preview Wrangler configurations declare the same additive
  SQLite class migration. The D1 schema is not migrated by this change.

## Authentication

Both HTTP requests and WebSocket connections are checked against the existing
session cookie and current D1 session. Only roles `GERANTE` and `ADMIN` are
allowed. Every request is checked again before the Agent receives it.

## Current heartbeat

The scheduled check is read-only against D1:
- `SELECT 1` connectivity probe;
- presence check for `users`, `sessions`, `missions`,
  `activity_journal` and `business_profiles` in `sqlite_master`;
- read-only inventory of the `d1_migrations` registry (count and latest
  migration name), or an explicit degraded status when the registry is absent;
- explicit `TENANT_ISOLATION: NOT_VERIFIED` status. Schema/table presence is
  never treated as proof of tenant isolation.

The hourly Cron wakes the Agent even when no browser is connected. The latest
status is persisted in the Agent's own Durable Object state. No
business records or personal data are selected. The status response also
reports that the reasoning model, GitHub/Cloudflare evidence adapters and
Stripe Sandbox connector are not connected, and that business writes and
Production actions remain disabled.

## Explicit non-capabilities

This tranche is not yet a general autonomous AI executive. It does not yet
contain an LLM/reasoning model, GitHub or Cloudflare control-plane adapters,
Stripe access, financial authority, business-data write tools, code execution,
deployment rights, or customer/tenant data access. It does not run continuously
in a hot process; Cloudflare wakes the Durable Object for scheduled work and
requests. The hourly heartbeat is durable and recurring, not a guarantee of
zero-latency 24/7 monitoring.

## Required next gates

1. Commit and pin a lockfile; validate the Agents SDK bundle on exact PR HEAD.
2. Run isolated Preview deployment with the new DO binding and prove hourly
   scheduling, state persistence across eviction/restart, and admin-only route.
3. Add a read-only evidence adapter for GitHub/Cloudflare using separate,
   narrowly scoped credentials and redact secrets/PII.
4. Add proposal records, immutable audit trail, approval/rejection UI, budgets,
   kill switch, and tenant authorization.
5. Add a bounded AI reasoning layer only after model availability, cost budget,
   data-retention and prompt-injection controls are agreed and tested.
6. Stripe remains test-only; no agent tool may create charges, refunds,
   transfers, payouts, or alter payment configuration without separate explicit
   approval and full sandbox tests.

No production deployment, D1 mutation, Stripe action, secret change, or merge
is part of this tranche.


## Runtime test gap and next verification tranche

The current `tests/nexus-supra-agent.test.mjs` is a source-contract/regression suite. It checks declared bindings, cron, route guards, read-only SQL patterns and explicit disabled capabilities. It does **not** prove actual Durable Object SQLite persistence after eviction/reconstruction, the real Cron handler, or authenticated HTTP/WebSocket behavior in the Cloudflare Workers runtime.

The next test tranche should use Cloudflare's Workers Vitest integration, not more source-regex assertions alone:
- instantiate the actual `NexusSupra` binding through the Workers test runtime;
- invoke the actual Agent route with an isolated D1 fixture and validate session/role/origin 401/403/200 behavior;
- inspect the Durable Object SQLite-backed state after multiple requests and verify it survives object reconstruction/isolation boundaries;
- invoke the scheduled handler with a synthetic `0 * * * *` controller and await `waitUntil` completion;
- verify tenant-isolation remains `NOT_VERIFIED` and all external/write capabilities remain disabled;
- include separate instance IDs and explicit cleanup so tests cannot leak state across files.

Cloudflare's current guidance recommends the Workers Vitest integration for tests that need real Worker runtime bindings and Durable Object storage; its Durable Objects test helpers can inspect SQLite storage and trigger alarms without waiting for wall-clock time. References:
- https://developers.cloudflare.com/workers/testing/vitest-integration/
- https://developers.cloudflare.com/durable-objects/examples/testing-with-durable-objects/
- https://developers.cloudflare.com/workers/testing/vitest-integration/test-apis/

The repository currently has no Vitest configuration or `@cloudflare/vitest-plugin` dependency. Add compatible pinned dev dependencies and a separate test configuration only after reviewing compatibility with the current `agents@0.35.0` package and existing Node test workflow. Do not silently replace or weaken the existing Node security suite.

## Dependency reproducibility

A generated npm v3 lockfile is now committed as `package-lock.json`; `agents@0.35.0` is pinned in the lock. The Worker build and V7 security workflows now use `npm ci` and include `package-lock.json` in their path filters. The lockfile was generated by npm in GitHub Actions, uploaded for review, then committed to this feature branch after successful dry-run validation. No package install script was executed (`--ignore-scripts`).
