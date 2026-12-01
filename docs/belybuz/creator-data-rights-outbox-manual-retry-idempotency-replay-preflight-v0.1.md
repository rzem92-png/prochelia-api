# Manual retry idempotency/replay preflight v0.1

Validates strict metadata for a proposed manual retry request, including bounded time, scope and dead-letter/approval fingerprints, and idempotency-key prior-state comparison. Duplicate active requests, completed replay and key/fingerprint conflicts are blocked.

This is not a storage-backed uniqueness check: the prior record is caller-provided, key hashing is assumed, atomic insert/locking is absent, concurrent requests can race, and no retry is persisted or scheduled. Integration requires durable unique constraints, atomic transaction and approval/authority/retention gates.
