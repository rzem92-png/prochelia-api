# BELYBUZ CB-007 — Outbox lease snapshot preflight v0.1

Pure, strict-schema preflight for a supplied lease snapshot, bound to tenant, event, consumer and outbox fingerprint.

Checks snapshot status, chronology, revocation marker and expiry. A passing result is only a candidate: the lease source is not authenticated, uniqueness/atomic acquisition is not verified, heartbeat freshness policy is not established, and the snapshot may be stale.

No storage read, lock acquisition, renewal, release, dispatch, retry, mutation, notification or side effect. Delivery and execution flags remain false. Sandbox/Draft only.
