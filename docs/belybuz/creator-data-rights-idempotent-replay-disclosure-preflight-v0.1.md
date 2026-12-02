# BELYBUZ CB-007 — Idempotent replay disclosure preflight v0.1

Pure envelope check before a potential replay-result disclosure. It requires exact tenant/request/decision binding across the caller scope, a supplied identity snapshot, and a supplied replay record. It checks provided snapshot status and timestamps against the caller clock. Explicit authentication and revocation freshness limits must be positive and no greater than five minutes; the supplied observations are blocked if older than their respective limit. Replay records must not be expired.

It does **not** authenticate the identity snapshot, verify authorization or revocation against an authority, query storage, verify record integrity, re-check request fingerprints or decision currentness, perform replay, disclose results, mutate, append, enqueue, or execute. `disclosureAllowed` remains false.

Tests cover scope mismatches, authentication/revocation freshness windows, future timestamps, record expiry, strict schema, allowlists, malformed values, accessors/proxies, and explicit non-effects.
