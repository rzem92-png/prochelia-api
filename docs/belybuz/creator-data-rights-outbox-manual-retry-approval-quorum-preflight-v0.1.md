# Outbox manual retry approval quorum preflight v0.1

Validates metadata for a proposed manual retry review: strict request schema, dead-letter fingerprint binding, 2–5 quorum requirement, unique approvers, requester excluded, approvals bound to the same fingerprint, allowlisted approval decision, and bounded request validity (up to one hour).

It does not authenticate reviewer identity, validate roles or authority, enforce separation-of-duties against an external identity provider, persist approvals, grant authority, schedule retry, or dispatch. A candidate only; operational retry remains disabled.
