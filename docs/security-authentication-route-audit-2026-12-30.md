# Authentication and authorization route audit

**Date:** 2026-12-30  
**Repository:** `rzem92-png/prochelia-api`  
**Base reviewed:** `main`  
**Scope:** static review of Worker authentication, route dispatch, role checks, tenant context, rate limiting, and adjacent route modules.  
**Change policy:** this document records findings only. It does not change runtime behavior or enable production writes.

## Executive summary

The Worker uses opaque server-side sessions rather than JWTs. Passwords are stored as PBKDF2-SHA256 hashes with per-password random salts; session tokens are generated from 32 random bytes and only their SHA-256 digests are stored in D1. The session cookie is HttpOnly, Secure, SameSite=Lax, scoped to `/`, and expires after seven days.

There are useful fail-closed controls: disabled users are rejected, sensitive routes perform server-side role checks, finance uses active organization membership, home-service evidence resolves an active organization membership, and a set of legacy endpoints is blocked until tenant isolation is complete.

**This review does not establish production readiness.** The most important remaining issues are the incomplete login-specific throttling, route-by-route authorization evidence, Origin handling for cookie-authenticated mutations, and inconsistent authorization patterns across older route families.

## Request and credential flow

1. `POST /api/auth/login` accepts email and password, normalizes the email, checks the active user record, and verifies the PBKDF2 password hash.
2. On success, the Worker generates a 32-byte cryptographically random session token, stores only its SHA-256/base64url digest in `sessions.token_hash`, and returns the raw token only in the `prochelia_session` cookie.
3. Authenticated requests read that cookie, hash the token, and join `sessions` to `users` in D1. The session must be unexpired and the user status must be `active`.
4. Route handlers then apply role checks and, where implemented, active organization membership and resource ownership checks.
5. `POST /api/auth/logout` deletes the matching session digest and expires the cookie.
6. Initial manager creation uses a separate `BOOTSTRAP_TOKEN` bearer secret and an atomic insert guarded by an empty `users` table.

Primary implementation: `src/index.js` (session helpers, login/logout/me/bootstrap, request dispatch). Schema: `migrations-preview-canonical/0000_auth_foundation.sql`.

## Route-family findings

### Authentication endpoints

- `/api/auth/login`: password verification and session creation are implemented.
- `/api/auth/me`: requires a valid session.
- `/api/auth/logout`: revokes the current session by deleting its digest.
- `/api/auth/status`: reports whether the caller is authenticated and whether bootstrap is required.
- `/api/auth/bootstrap`: requires `BOOTSTRAP_TOKEN`; creation is constrained to the first user.

### Global request protections

- Mutating methods are checked by `securityOriginAllowed()`.
- A missing `Origin` header is accepted. When present, it must match configured `CORS_ORIGIN`, or one of two hard-coded Pages origins.
- A persistent rate limiter runs for mutating methods. Sensitive paths, including `/api/auth/*`, are limited to 20 requests per IP/path per 60-second bucket; other mutations use 120.
- The limiter hashes the selected IP and route, then performs a read followed by an update/insert. This is not an atomic increment under concurrency.
- The current generic limiter does not identify a login account/email, so it is not equivalent to per-account failed-login throttling.

### V7 routes

`src/index.js` resolves a session before passing auth context to `handleV7Route()`. In `src/v7-routes.js`, the permissions check and audit endpoint explicitly require the authenticated `gerante` role. Most other V7 checks accept request-body data and perform validation/calculation without requiring a session. Confirm that these are intentionally public, stateless validators and do not expose private records or privileged operations.

### Home-service evidence

`src/home-service-evidence-routes.js` requires a resolved session, then requires an active user membership in an active organization. It checks actor ownership for evidence creation/upload and uses a separate upload capability token. The upload token is hashed before comparison; consent references are HMAC-SHA256 signed with a dedicated Worker secret. This is a separate capability from the login session.

### Finance workspace

`financeAuth()` requires a session and resolves active OWNER/MANAGER/FINANCE membership for organization finance access. Personal finance fallback is restricted to client/intervenant roles. Organization writes require an allowed organization finance role.

### Legacy tenant-scoped routes

The Worker has an explicit `TENANT_SCOPE_BLOCKED_ROUTES` denylist returning 503 for legacy routes whose tenant ownership is not yet proven. This is a positive fail-closed measure; do not remove entries merely to restore functionality. Each route should be enabled only after a test proves both role authorization and cross-tenant isolation.

### Accounting module

`src/accounting-api.js` requires `auth.user.id` and `auth.tenant.id`, and applies tenant-role checks. The review did not find a call to `handleAccountingRoute()` in `src/index.js`; confirm whether this module is intentionally not wired into the Worker or is mounted elsewhere before treating its controls as effective in production.

## Findings and recommended order

| Priority | Finding | Evidence | Recommended action |
|---|---|---|---|
| P1 | Login-specific throttling is not demonstrated | `0020_auth_login_rate_limits.sql` creates a table, but the reviewed `login()` path does not use it | Implement atomic per-account and per-IP failed-attempt limits; avoid account-enumeration differences; add tests |
| P1 | Origin check accepts requests with no Origin | `securityOriginAllowed()` returns true when Origin is absent | Define an explicit policy for cookie-authenticated browser mutations; retain non-browser integrations via a separate authenticated mechanism |
| P1 | Route authorization is not uniform | V7 checks only protect selected handlers; older route families use different guards | Produce an endpoint/method matrix with required session, role, tenant, ownership, and expected status |
| P1 | Tenant denylist must remain enforced | `TENANT_SCOPE_BLOCKED_ROUTES` blocks a set of unverified legacy routes | Add negative cross-tenant tests before removing any block |
| P2 | Generic rate-limit counter is not atomic | SELECT then UPDATE/INSERT in `productionRateLimit()` | Use a single atomic D1 upsert/increment with a uniqueness constraint and verify concurrent behavior |
| P2 | Session rotation/revocation lifecycle needs tests | Seven-day session; logout revokes current session; no rotation was confirmed in this review | Test logout, disabled-user rejection, expiry, concurrent sessions, password change, and administrative revocation |
| P2 | Accounting route wiring is unclear | Module defines guarded handler; no dispatcher call found in reviewed Worker entry point | Confirm deployment/mounting path and add integration tests against the actual Worker |
| P2 | Authorization contract documentation is fragmented | No single route-level auth contract was identified during this review | Maintain a versioned route matrix and link it to tests |

## Required acceptance tests before enabling protected customer workflows

- Invalid password and unknown email return indistinguishable authentication failures.
- Inactive user cannot use an existing session.
- Expired or revoked session returns 401.
- Logout invalidates the current token immediately.
- A client cannot read or mutate another client's resources.
- A provider cannot access another provider's assignments or evidence.
- A user with membership in organization A cannot read or mutate organization B by changing headers, query parameters, or resource IDs.
- Caller-supplied role/tenant fields never override session and membership data.
- Every sensitive mutation rejects disallowed browser origins and has an explicit policy for requests without Origin.
- Login throttling survives concurrent requests and cannot be bypassed by changing email casing or whitespace.
- Every V7 endpoint is classified as public stateless validation or protected business operation, with tests for that classification.
- Accounting routes are exercised through the deployed Worker dispatcher, not only unit-tested as a standalone module.

## Non-goals and limitations

This was a static repository review, not a penetration test. No production or Preview D1 data was read or modified; no credentials, secrets, or live session tokens were accessed. No CI workflow was run as part of this document-only change. The report does not certify compliance or production readiness.
