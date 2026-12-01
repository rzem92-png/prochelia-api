# Approval freshness and revocation preflight v0.1

Validates a metadata snapshot of approvals: policy fingerprint binding, unique reviewer IDs, requester exclusion, quorum, approval age/expiry, and recent revocation-check timestamps. Revoked or stale snapshots are blocked.

This does not authenticate approval or revocation sources, verify credentials, check a live revocation registry, enforce transactional freshness at execution time, or grant authority. The snapshot claims are untrusted; no retry or mutation occurs.
