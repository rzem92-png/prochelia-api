# BELYBUZ CB-007 — Retention review preflight v0.1

Pure preflight over a supplied retention snapshot. Exact tenant/request/decision binding, strict fields, status allowlist, and timestamp consistency. Expired, disposition-pending, review-due, elapsed expiry, or overdue review returns a review candidate; otherwise a current snapshot candidate.

No snapshot authenticity verification, storage lookup, retention policy execution, disposition, erasure, disclosure, mutation, append, outbox, or execution.
