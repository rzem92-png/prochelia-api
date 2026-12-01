# ORBIT request idempotency — integration contract (prototype only)

## Purpose
Prevent retrying clients from creating duplicate tool requests and make payload changes under the same idempotency key explicit.

## Scope
The key is bound to the trusted `owner_id` and `tenant_id` obtained from verified server authentication. Client-supplied owner or tenant identifiers are never used as authority.

## Input
- Idempotency key: 8–128 ASCII characters from `A-Z a-z 0-9 . _ : -`.
- Payload fingerprint: lowercase SHA-256 hex (64 characters) over a canonicalized representation of the accepted request fields. Do not fingerprint untrusted unknown fields or include volatile timestamps/request IDs.
- The canonicalization and fingerprint calculation must be versioned. A version prefix should be included in the hash input when canonicalization changes.

## Decisions
- No scoped record: `create` (still subject to atomic insert).
- Same scope + same key + same fingerprint: `replay` with request ID only. The caller must re-check current authorization before returning any stored response or request details.
- Same scope + same key + different fingerprint: `conflict`; do not silently mutate the original request.
- Scope mismatch: `scope_conflict`; return no stored identifier or payload.
- Invalid input or malformed existing record: fail closed.

## Required persistence guarantees (not implemented)
1. Unique constraint on `(tenant_id, owner_id, idempotency_key)`.
2. Atomic insert/claim; handle uniqueness race by re-reading within the same trusted scope and applying the decision helper.
3. Persist fingerprint, request ID, status and timestamps together transactionally.
4. Never use a check-then-insert sequence without uniqueness/transactional protection.
5. Define expiry/retention with product, privacy and abuse review before implementation.
6. Replay is not authorization: verify current membership, ownership, tenant and request access on every replay.
7. Rate-limit key attempts and avoid logging raw keys/fingerprints.

## Explicit non-goals
This helper is pure and does not implement database persistence, concurrency, authentication, rate limiting, cryptographic fingerprint generation, request execution, AI, or deployment.