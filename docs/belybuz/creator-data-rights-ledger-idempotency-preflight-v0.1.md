# BELYBUZ CB-007 — Idempotency preflight v0.1

Pure preflight over a supplied idempotency-record snapshot. It distinguishes an absent-record candidate, same-fingerprint replay candidate, and mismatched-fingerprint conflict candidate.

Bindings are exact: tenant, request, operation, key, fingerprint, record expiry, and result identifiers/version. Strict schemas reject unknown keys and unsafe objects.

**Not verified or performed:** storage lookup authenticity, record integrity, authorization, write permission, replay, conflict persistence, append, outbox, side effect, or execution. Absence from the input is not proof of absence from durable storage; caller must perform an authoritative lookup and atomic uniqueness enforcement.
