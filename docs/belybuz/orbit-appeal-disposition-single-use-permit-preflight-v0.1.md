# ORBIT Appeal disposition single-use permit preflight v0.1

**Status: isolated metadata-only prototype. Draft / NO-GO integration.**

## Distinct scope
Adds a request-to-permit binding and *consumption-state* preflight after the approval-quorum metadata helper (#624). It does not duplicate quorum validation. It checks a short-lived permit claim, exact operation/request/idempotency fingerprints, current proposal/policy/hold/quorum snapshots, revocation version, and an unused one-use consumption snapshot.

## Contract
- Only `delete` or `pseudonymize` operation labels; no execution.
- Permit claims: issued, maxUses=1, useCount=0, version and revocation version positive, lifetime <= 60s.
- Current snapshot: closed proposal, clear hold, active policy, approved quorum, exact scope/fingerprints, matching revocation version; <=15s freshness and <=15s expiry.
- Request: exact permit/request/actor/tenant/creator/appeal/proposal bindings, purpose allowlisted, timestamps bounded to <=15s and within permit/current snapshot.
- Consumption snapshot: `unused`, count 0, version positive, exact request/idempotency fingerprints, <=5s freshness/expiry.
- Scope is exact and tenant/case-bound; strict plain objects, no unknown fields, getters or proxies.

## Output semantics
`preflightValid=true` is shape/binding/time validation only. All authorization and execution flags remain false: permit authority is unverified; revocation, legal hold, retention policy, quorum, atomic consumption and idempotency-store state are not verified; permit is not consumed; no data or audit changes occur.

## Integration blockers
Authenticated server identity/tenant; cryptographically verified permit and source snapshots; persisted authorization and quorum; authoritative legal-hold/policy read; revocation check; atomic single-use consumption with unique idempotency constraint; transaction/outbox; privacy-minimized append-only audit; rollback/recovery; independent legal/security review; route/UI and E2E tests.

**Do not wire to routes, storage or any deletion/pseudonymization executor.**
