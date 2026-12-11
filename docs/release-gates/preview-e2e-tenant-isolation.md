# BELYBUZ — Preview E2E tenant-isolation release gate

Status: **SPECIFICATION ONLY — NOT EXECUTED**  
Date: 2026-12-11  
Scope: API PR #919 / #920 and frontend PR #145 / #146.  
Environment: isolated Cloudflare Preview + disposable D1 fixture. Never Production.

## 1. Non-negotiable safety boundary

- Use synthetic users, organizations, clients, providers, missions and service records only.
- Use a disposable Preview D1 database or a verified isolated clone. Do not run destructive setup against shared or Production D1.
- Do not enable mission writes, payment writes, payouts, webhooks, real PSP credentials, production secrets, or production deployment.
- Keep all four pull requests in Draft until this gate and the separate backup/restore gate have evidence.
- A structural smoke test or unit test is not an end-to-end authorization test.

## 2. Required fixture

Create two independent active organizations, **ORG_A** and **ORG_B**, with no shared resource links.

Create synthetic accounts and active memberships:
- ORG_A: OWNER_A, MANAGER_A, SUPPORT_A, CLIENT_A, PROVIDER_A.
- ORG_B: OWNER_B, CLIENT_B, PROVIDER_B.
- One suspended member and one user with no membership.

Create resources:
- CLIENT_A and PROVIDER_A linked only to ORG_A.
- CLIENT_B and PROVIDER_B linked only to ORG_B.
- MISSION_A linked only to ORG_A and assigned to CLIENT_A / PROVIDER_A.
- MISSION_B linked only to ORG_B and assigned to CLIENT_B / PROVIDER_B.
- One unassigned ORG_A mission, if supported by the schema.
- Synthetic prestation names only; no addresses, phone numbers, emails or payment data in mission responses.

Use the actual migration chain and schema constraints from the repository to build fixtures. Do not invent columns or bypass foreign keys. Record migration identifiers and the D1 database identifier (redacted to a non-secret environment label) in the test report.

## 3. API authorization matrix — GET /api/missions

For each request, assert HTTP status, stable error code where applicable, response schema, and absence of forbidden fields.

| Actor | Selected tenant | Expected |
|---|---|---|
| no session | ORG_A | 401 |
| CLIENT_A | ORG_A | 200; only MISSION_A if assigned to CLIENT_A |
| PROVIDER_A | ORG_A | 200; only MISSION_A if assigned to PROVIDER_A |
| SUPPORT_A | ORG_A | 200; only resources allowed by documented SUPPORT policy |
| OWNER_A | ORG_A | 200; only active ORG_A-linked missions |
| CLIENT_A | ORG_B | 403 membership denied |
| PROVIDER_A | ORG_B | 403 membership denied |
| CLIENT_B | ORG_A | 403 membership denied |
| user without membership | ORG_A | 403 membership denied |
| suspended member | ORG_A | 403 membership denied |
| any authenticated actor | missing/invalid tenant header | 400 |
| any actor | malformed / excessive offset | 400 |

Important: the support role's mission-read permission does not automatically grant access to all client/provider personal records. Verify the documented product policy and resource-level constraints; fail the release gate if the policy is ambiguous.

## 4. API authorization matrix — GET /api/missions/:id

- OWNER_A / MANAGER_A / SUPPORT_A may read only when their explicit organization permission and active mission resource link permit it.
- CLIENT_A can read MISSION_A only if the backend verifies the authenticated user's ownership/participation relation.
- PROVIDER_A can read MISSION_A only if the backend verifies the authenticated user's assignment relation.
- ORG_B actors must not distinguish a foreign mission from a nonexistent mission; expected response is the same not-found contract.
- Random IDs, malformed IDs, encoded slashes, extra path segments and `/api/missions/validate` must not bypass the route matcher.
- No detail response may expose street address, access instructions, private contact details, financial amounts, bank data, internal notes, identity documents, security codes or payment metadata unless a separately approved endpoint and explicit permission require them.

## 5. Frontend / Pages BFF checks

Run against the exact Preview deployment built from the candidate PR heads:
- Login, session refresh and logout use same-origin BFF routes and HttpOnly session cookies.
- BFF forwards the session cookie and tenant selector only to the configured Worker Service Binding.
- No global network fallback or direct browser-to-Worker bypass.
- GET missions and GET one mission detail succeed for authorized actors.
- POST, PUT, PATCH, DELETE and unsupported mission routes are denied by the BFF.
- Encoded slash, traversal-like segments, validation route, empty IDs and extra path segments are rejected.
- Switching ORG_A to ORG_B clears mission and detail state immediately; late responses from ORG_A must never render in ORG_B.
- No localStorage/sessionStorage, document.cookie, innerHTML, eval, payment route or financial data in the read-only UI.
- Check keyboard navigation, accessible labels, loading, empty, expired-session, forbidden and service-unavailable states.

## 6. Pagination and data-minimization checks

- Page size is bounded at 50; the API fetches at most pageSize + 1 rows.
- Ordering is deterministic for equal timestamps (include a unique tie-breaker).
- Offsets 0, 50, 100, maximum accepted offset, malformed values and out-of-range values are tested.
- No duplicates or omissions across pages while the fixture remains unchanged.
- Verify exact response keys; reject unexpected PII/financial keys, not just known examples.
- Verify `Cache-Control: no-store` on authenticated responses.

## 7. Negative / abuse checks

- Tamper with the organization header after login.
- Replay a request after membership suspension or resource-link revocation.
- Use another user's mission ID and another tenant's mission ID.
- Attempt method override and content-type tricks.
- Send oversized, malformed and repeated query parameters.
- Verify server-side authorization is authoritative; browser state and supplied IDs never grant access.
- Confirm errors do not disclose whether a foreign resource exists.

## 8. Evidence required before approval

Attach to the release-gate issue:
1. Exact API and frontend commit SHAs tested.
2. Preview deployment identifiers and timestamps.
3. Disposable D1 fixture/migration report.
4. Machine-readable test output with every matrix row PASS/FAIL.
5. Sanitized request/response evidence for positive and negative cross-tenant cases.
6. Browser evidence for tenant switching and stale-response cancellation.
7. Confirmation that no Production, R2 write, real payment or remote migration occurred.
8. Reviewer sign-off for authorization policy, data minimization and RGPD review.

A test row without captured evidence is **NOT RUN**, not PASS.

## 9. Stop conditions

Immediately mark the gate **FAIL / NO-GO** if:
- Any actor can read a foreign tenant's mission.
- Any client/provider can read another participant's mission.
- Any personal or financial field outside the approved response contract appears.
- A BFF write method or unsafe path reaches the Worker.
- A stale tenant response is rendered after tenant switching.
- The test target cannot be proven to be isolated Preview D1.
- Any Production secret, deployment or payment configuration is touched.

## 10. Current known state

The API PRs #919 and #920 have CI success reported on their exact candidate SHAs. Frontend PRs #145 and #146 have structural smoke success. Those results do **not** prove this E2E gate has run. Current gate state remains **NOT RUN / NO-GO** until all evidence above is attached.
