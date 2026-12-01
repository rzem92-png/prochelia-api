# BELYBUZ backend boundary — evidence and decision

Audit date: 2026-12-01. Read-only inspection of the repository's `main` branch. This document is a boundary decision, not an implementation approval.

## Verified repository facts

- The historical API entry point is `src/index.js` (about 239.7 KB at the inspected revision), with a single Worker router and substantial existing domain logic.
- The entry point imports and dispatches `handleV7Route` from `src/v7-routes.js`; the V7 handler is additive and returns `null` for unmatched paths so the main router continues.
- The current session resolver in `src/index.js` uses the `prochelia_session` cookie. The cookie is HttpOnly, Secure and SameSite=Lax; session tokens are random and stored as SHA-256 hashes with a 7-day TTL. The resolver joins `sessions` and `users`, checks session expiry and active user status, and returns a user/session context.
- The returned session context does not include tenant membership/tenant ID. The user role is global to the session user row.
- `src/accounting-api.js` is an isolated module that requires both `auth.user.id` and `auth.tenant.id`, and its SQL scopes accounting records by tenant. It is not imported or dispatched by `src/index.js` at the inspected revision; its tests call the module directly.
- `src/v7-routes.js` contains a mixture of pure input validators and a few session-protected routes. Authentication on a validator route does not establish a BELYBUZ tenant/owner authorization model.

## Architecture decision

BELYBUZ must not be added as a route or schema family inside the historical PROCHÉLIA backend. Keep the product boundary at a dedicated service/repository `belybuz-api`. Repository search returned no matching repository at this audit time; none was created.

## First integration prerequisites

1. Dedicated repo, deployment and secret namespace; no inherited production secrets.
2. Explicit tenant membership/owner identity contract and server-verified actor context.
3. Dedicated migration lineage, D1 and R2 jurisdiction/locking policy; reconciled lineage before any migration.
4. Route/service boundary with no fallback to PROCHÉLIA handlers and no client-supplied actor/tenant authority.
5. Tests proving cross-tenant and cross-owner denial, non-enumeration, session revocation/expiry, idempotency race safety and transactional event/ledger integrity.
6. Separate Preview-only sandbox for ORBIT/Supra tools; no execution or release until independent approval evidence.
7. Document data flows, retention, privacy, GDPR roles, support escalation and incident ownership.

## Explicit non-goals / NO-GO

No repository creation, code integration, route wiring, migration, authentication reuse, storage provisioning, AI invocation, build execution, payment, deployment or Production change was performed. The existing BELYBUZ prototypes remain isolated and Draft.

## Source evidence

- `src/index.js`: https://github.com/rzem92-png/prochelia-api/blob/main/src/index.js
- `src/v7-routes.js`: https://github.com/rzem92-png/prochelia-api/blob/main/src/v7-routes.js
- `src/accounting-api.js`: https://github.com/rzem92-png/prochelia-api/blob/main/src/accounting-api.js
- Reservation preflight #593: https://github.com/rzem92-png/prochelia-api/pull/593
- Settlement guard #594: https://github.com/rzem92-png/prochelia-api/pull/594
