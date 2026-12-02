# BELYBUZ CB-007 — Replay legal-hold preflight v0.1

A pure gate for a supplied hold snapshot before a potential idempotent replay disclosure. Exact tenant/request/decision binding, hold source identifiers/fingerprint, timestamp freshness, expiry, and allowlisted status are validated. Active or unknown hold status blocks.

The snapshot is only input evidence: authenticity, storage lookup, live hold recheck, authorization, replay, disclosure, mutation, and execution are not performed or authorized. A clear snapshot returns a candidate only; disclosure remains false.

Adversarial tests cover active/unknown/clear, scope mismatches, time boundaries, malformed values, strict shape, accessors and proxies.
