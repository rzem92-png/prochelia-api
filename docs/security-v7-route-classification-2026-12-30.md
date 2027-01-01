# V7 route authorization classification

**Date:** 2026-12-30  
**Repository:** `rzem92-png/prochelia-api`  
**Reviewed file:** `src/v7-routes.js` on `main`  
**Related security audit:** consolidated authentication audit; follow-up issue #1246.

## Purpose

This is a route-by-route classification of the V7 dispatcher. It distinguishes public, stateless validation/calculation helpers from handlers that require an authenticated manager session. It does not change runtime behavior.

## Route matrix

| Method | Route | Current authorization in handler | Classification / constraint |
|---|---|---|---|
| GET | `/api/v7/status` | None | Public health/status metadata only |
| POST | `/api/v7/check/email` | None | Public stateless syntax/normalization helper; do not use as proof of account ownership |
| POST | `/api/v7/check/account` | None | Public stateless payload validator |
| POST | `/api/v7/check/permissions` | Authenticated session; role must be `gerante` | Protected; role is taken from session, not request body |
| POST | `/api/v7/check/intervenant` | None | Public stateless payload validator; not a provider identity check |
| POST | `/api/v7/check/document` | None | Public stateless payload validator; not document authenticity verification |
| POST | `/api/v7/check/expiration` | None | Public stateless date calculation |
| POST | `/api/v7/check/transport` | None | Public stateless payload validator |
| POST | `/api/v7/check/mission` | None | Public stateless payload validator; not authorization to create/read a mission |
| POST | `/api/v7/check/mission-transition` | None | Public stateless transition validator; not a persisted state transition |
| POST | `/api/v7/check/availability` | None | Public stateless payload validator; not a reservation or availability lookup |
| POST | `/api/v7/check/conflict` | None | Public stateless payload validator/calculation |
| POST | `/api/v7/check/pricing` | None | Public stateless calculation; not a quote or binding price |
| POST | `/api/v7/check/qr` | None | Public stateless payload validator; not QR signature/ownership verification |
| POST | `/api/v7/check/payment` | None | Public stateless payload validator; not payment authorization or settlement |
| POST | `/api/v7/finance/calculate` | None | Public body-driven calculator; never treat caller-supplied values as ledger/accounting truth |
| POST | `/api/v7/check/pre-mission` | None | Public stateless readiness calculation; not mission authorization |
| POST | `/api/v7/security/idempotency` | None | Public stateless key-format/check helper; not a persisted idempotency lock |
| POST | `/api/v7/security/audit` | Authenticated session; role must be `gerante` | Protected; actor ID and role are overwritten from the authenticated session |
| POST | `/api/v7/strategy/indicators` | None | Public body-driven calculation; not a trusted organization KPI endpoint |

## Security interpretation

The absence of authentication on a V7 helper is not automatically a vulnerability if it is strictly stateless, derives its output only from the submitted payload, and does not read or mutate private records. The API contract must not present these helpers as authoritative checks of identity, ownership, tenant membership, payment, document authenticity, persisted availability, or mission state.

The two privileged routes, `/api/v7/check/permissions` and `/api/v7/security/audit`, explicitly require `auth.user` and the `gerante` role. Their existing tests cover anonymous rejection (401), non-manager rejection (403), and ignoring caller-supplied role/actor fields.

## Required follow-up tests

- [ ] Verify each route classified as public remains independent of D1 and does not return private records.
- [ ] Verify `/api/v7/check/permissions` and `/api/v7/security/audit` return 401 without a session and 403 for a non-manager.
- [ ] Verify audit actor identity always comes from the authenticated session.
- [ ] Verify any future V7 handler that reads or writes persistent business data must add server-side session, role, tenant, and resource-ownership checks before release.
- [ ] Verify public validators are rate-limited at the edge if exposed to untrusted high-volume traffic; do not add authentication to pure validators solely to disguise abuse controls.

## Scope and limitations

Static code classification only. No runtime code, D1 data, secrets, or production configuration were changed. No deployment or CI run was performed. This document is not a security certification.
