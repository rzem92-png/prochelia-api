# BELYBUZ CB-007 — Replay retention and legal-hold preflight v0.1

Pure, fail-closed comparison of supplied scope, retention snapshot and legal-hold snapshot. Checks exact tenant/request/decision/record binding, strict schemas, known status enums, and coherent timestamps.

An active or unknown legal hold blocks. Expired, disposition-pending, elapsed expiry or overdue review returns a review candidate. A clear snapshot only returns a candidate; it does not authorize disclosure or deletion.

No storage query, snapshot authenticity validation, policy evaluation, disposition, erasure, disclosure, mutation, append, outbox, or execution.
