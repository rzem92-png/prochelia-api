# Manual retry atomic transaction-plan preflight v0.1

Validates a proposed three-operation transaction plan with strict ordering: compare-and-swap claim, unique retry-request insert, and audit append. All operation metadata must bind the same transaction, tenant/event/consumer scope and request/idempotency fingerprints. The deadline must be strictly after the plan timestamp and no more than five minutes later.

This is only a structural plan. It does not prove that the database supports or enforces atomicity, uniqueness, CAS, rollback, or isolation; no transaction executes and no retry is scheduled.
