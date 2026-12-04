# ORBIT tool-request lifecycle transition preflight v0.1

Pure, non-mutating CB-004 state-transition gate. The status graph is server-controlled; the creator can only request withdrawal of an owned request, never set staff statuses. Staff transitions are role-bound and versioned, with expected/current status checks. Advanced transitions require an evidence fingerprint. `available` is permitted only from `release_review` and requires exact request/tenant/version/fingerprint binding plus tests, security review, staging, approval, independent reviewer and fresh release evidence.

Action idempotency checks a supplied prior record only. Missing action record is not verified. A valid transition or withdrawal is only a candidate; no status change, processing cancellation, publication, storage, release approval or execution occurs. Integration must enforce atomic CAS, event ledger, cancellation/revocation, permissions, audit and race tests.
