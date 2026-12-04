# Receipt canonical fingerprint preflight v0.1

A pure, fail-closed candidate validates the SHA-256 digest of a fixed-field canonical receipt representation.

## Checks
- Exact tenant/event/consumer scope and expected transaction, plan, request, and idempotency fingerprints.
- Explicit canonical field order; digest is recomputed rather than accepted as a caller label.
- Committed/rolled-back marker consistency; unknown outcomes are blocked.
- Safe own-data descriptor snapshots, with no getter invocation.

## Limits
A matching digest is integrity consistency only. It does not prove receipt authenticity, storage commit/rollback, issuer authority, atomicity, retry permission, dispatch, or execution. Inputs and evidence are caller supplied; all execution flags remain false.
