# BELYBUZ — V7 route security review

Status: static source review only. No runtime, D1, deployment or production verification is implied.
Reviewed ref: `belybuz/adaptive-ecosystem-contracts-20261213`, source snapshot 2026-12-13.

## Scope and method

Reviewed `src/v7-routes.js` on the PR branch. This review classifies route-level checks visible in that file. It does not claim that the Worker dispatcher, middleware, rate limits, CORS, or Cloudflare perimeter add protections unless separately verified.

## Observed route classes

### Public utility/validation routes (no local session check in this handler)

The following paths parse caller-supplied JSON and invoke helper functions without checking `auth.user` in the visible route handler:

- `GET /api/v7/status`
- `POST /api/v7/check/email`
- `POST /api/v7/check/account`
- `POST /api/v7/check/intervenant`
- `POST /api/v7/check/document`
- `POST /api/v7/check/expiration`
- `POST /api/v7/check/transport`
- `POST /api/v7/check/mission`
- `POST /api/v7/check/mission-transition`
- `POST /api/v7/check/availability`
- `POST /api/v7/check/conflict`
- `POST /api/v7/check/pricing`
- `POST /api/v7/check/qr`
- `POST /api/v7/check/payment`
- `POST /api/v7/finance/calculate`
- `POST /api/v7/check/pre-mission`
- `POST /api/v7/security/idempotency`
- `POST /api/v7/strategy/indicators`

These appear to be validation/calculation helpers based on request payloads, not proof of authorization or durable business operations. Their names must not be interpreted as executing a mission, authorizing a payment, checking a real QR against a persisted record, or reserving capacity. Confirm helper purity and input-size bounds in tests before treating them as safe public endpoints. Add rate limiting, strict body-size limits, schema validation and generic error responses at the Worker boundary.

### Locally authenticated route

- `POST /api/v7/check/permissions`: requires `auth.user` and global role `gerante`; it does not establish tenant/workspace scope in this handler.
- `POST /api/v7/security/audit`: requires `auth.user` and global role `gerante`; actor ID and role are overwritten from the authenticated session before the helper call. This handler returns an audit-shaped result, but persistence must not be assumed without inspecting the helper and runtime schema.

These checks are positive controls but are not tenant authorization. A global role cannot replace membership and permission checks scoped to a workspace.

## Findings and risk boundaries

1. **Naming ambiguity:** public helper routes with names such as payment, QR, mission, availability and idempotency can be mistaken by clients for authoritative operations. API documentation and response contracts must clearly label them as stateless validation only unless backed by persisted state and authorization.
2. **Abuse surface:** public POST helper endpoints need bounded JSON size, strict schemas, request-rate controls and tests for malformed/deep/oversized payloads.
3. **Error leakage:** the catch block returns `error.message` in a 500 response. Replace with a stable generic error code and server-side correlation logging before exposing this handler to untrusted production traffic.
4. **No tenant boundary:** locally authenticated checks use a global user role, not an authenticated workspace membership. Do not use these checks to authorize creator, team, event, order, rights or finance data.
5. **Dispatcher still matters:** this file alone does not establish whether the Worker calls it before/after session resolution, whether a global middleware protects all routes, or whether rate limits are applied. Verify the complete dispatch path and test it at the Worker boundary.

## Required tests before exposure

- Unauthenticated request behavior for each route, including the global middleware path.
- Public helper purity: no D1/R2 writes, no external fetch, no state mutation.
- Oversized, malformed, deeply nested and unexpected-property JSON bodies.
- Rate-limit behavior and stable 429 response.
- Generic 500 response without stack/message disclosure.
- Authenticated global-role checks for permissions and audit.
- Forged role, user ID, tenant ID, workspace ID in headers/body/query must never change the principal.
- Cross-workspace negative tests once a canonical membership resolver exists.
- Integration tests against the actual Worker entry point, not only direct helper invocation.

## Safe implementation order

1. Map every route at the actual Worker dispatcher and record inherited middleware.
2. Decide explicitly which helper routes are intentionally public; rename/document them as stateless validators if appropriate.
3. Add common body limits, schema validation, rate limiting and generic error handling.
4. Establish a canonical tenant/workspace membership resolver from server-side records only.
5. Add route-level policy checks using the resolved workspace principal.
6. Only then add creator workspace, commerce, rights and finance read/write routes.
7. Prove tenant isolation, idempotency, ledger invariants and PSP webhook verification in tests before enabling any money movement.

## Explicit non-actions

This review adds no route, middleware, migration, SQL, auth behavior, payment behavior, D1/R2 operation, secret, deployment or production change. Production remains NO-GO pending the gates above.


## Dispatcher follow-up (verified source call-site)

A code-search excerpt from the main Worker entry point shows this dispatch sequence:

```js
if (url.pathname.startsWith('/api/v7/')) {
  const v7Auth = await getSessionUser(request, env).catch(() => null);
  const v7Response = await handleV7Route(request, env, url.pathname, v7Auth);
  if (v7Response) return v7Response;
}
```

This means the dispatcher attempts session resolution, but deliberately converts any resolver error into `null` and still invokes the V7 handler. Consequently, the public helper routes listed above are reachable without a valid session unless another upstream guard, not established by this call-site, blocks them. The two locally authenticated routes must reject null auth themselves, as they currently do.

This confirms the review's concern: **session lookup is not equivalent to route authentication**. The safe fix is not to blindly require authentication on every V7 helper (some may be intentionally public), but to classify each route, enforce an explicit policy, bound and rate-limit public validators, and test unauthenticated requests through the real Worker entry point. Do not silently convert resolver failures to public access for routes intended to be private.


## Remediation increment — generic V7 500 response

On 2026-12-13, the V7 handler catch block was changed to return the stable code `INTERNAL_SERVER_ERROR` instead of reflecting `error.message` to the caller. A regression test was added to `tests/v7-security.test.js` using malformed JSON and asserting that parser details are not disclosed.

Commits:
- `686bb182b78738382dd545dc1eb615d96ddae2ba` — runtime response hardening.
- `e852b1ed774449dd5c77557c2c0f4a17c5f968e8` — regression test.

Validation status at the time of this review: the regression was implemented and initially validated on an earlier commit. The current PR head is separately verified below. This change does not resolve the public-route policy, rate limiting, body-size limits, tenant membership or dispatcher-level integration gaps.


## CI verification update

GitHub Actions now reports two successful checks for commit `0fbd7397f71843f38158801b97739a928219d801`:
- Worker build validation run `49091741701`: syntax checks, guarded workflow lint, isolated Preview config generation and Wrangler dry-run bundle validation all succeeded. No deployment step ran.
- V7 security regression run `49091741711`: workflow lint and the configured authorization/security regression suite completed successfully.

This confirms those configured checks passed on that commit. It does not prove Preview runtime behavior, tenant isolation, payment processing, or production readiness.


## Exact PR-head CI verification — 2026-12-13 09:18 UTC

The current PR head `ae54d3f13921929aa02b6c26e1464c9ab696d72b` has two completed successful GitHub Actions runs:
- Worker build validation run `49091925649` — `success`.
- V7 security regression tests run `49091925565` — `success`.

These runs are attached to the exact current PR head, not merely an earlier commit. They establish that the configured CI jobs passed for this source snapshot. They do not establish a deployed Preview runtime, tenant isolation, PSP end-to-end processing, refunds, creator settlements, legal clearance or Production readiness. No deployment, migration, D1/R2 operation or production payment action was performed.


## Remediation increment — bounded JSON request bodies

On 2026-12-13, the V7 route handler was updated to use a shared bounded JSON reader for all 19 request-body parsing sites:

- Maximum decoded request body: 16 KiB.
- Rejects an invalid declared `Content-Length` and rejects a declared length above the limit.
- Counts streamed bytes while reading, so the limit still applies when `Content-Length` is absent or not trustworthy.
- Returns HTTP 413 with the stable code `PAYLOAD_TOO_LARGE` for an over-limit body.
- Keeps malformed JSON and other unexpected parsing failures behind the generic `INTERNAL_SERVER_ERROR` response.
- Regression tests cover declared oversize and streamed oversize requests.

This closes the request-size-bound gap for the V7 handler itself. It does **not** implement route-specific schemas, nesting-depth limits, rate limiting, public/private policy enforcement, or end-to-end Worker dispatcher tests. The 16 KiB ceiling must be checked against real client payload requirements before production exposure.

Source: `src/v7-routes.js`; tests: `tests/v7-security.test.js`; commit: `a606a45fdfe148d5cbc60c61d736e5b2e55a821d`.


## Worker middleware follow-up — inherited rate limit

A further source trace of the production wrapper in `src/index.js` confirms that mutating requests are passed through `productionRateLimit(request, env)` before the main handler and therefore before the V7 dispatcher. The current policy uses a 60-second window, a per-route bucket and a hashed request subject; the general bucket allows up to 120 requests per minute and the sensitive bucket up to 20. The sensitive-path allowlist currently names auth, security, payments, support, complaints, background jobs and backup routes; it does not explicitly name `/api/v7/*`, so V7 POST helpers currently inherit the general 120/minute policy rather than the sensitive 20/minute policy. Missing D1 on mutating requests is rejected with 503 before the limiter.

This confirms an inherited rate limit exists, but it does not establish that 120/minute is the right abuse budget for each public validator, that the subject identifier is trustworthy outside the Cloudflare edge, or that concurrent counter updates are atomic under load. Do not describe this as a V7-specific tuned limit. A dedicated V7 policy requires route classification and load/concurrency tests before changing shared middleware.
