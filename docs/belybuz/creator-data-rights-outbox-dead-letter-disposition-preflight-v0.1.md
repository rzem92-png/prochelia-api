# Outbox dead-letter disposition preflight v0.2

Non-mutating review gate for a dead-letter candidate. It snapshots exact own data descriptors and validates scope, attempt exhaustion, bounded counters, allowlisted failure/reason/disposition and chronological timestamps. Root and nested Proxy get traps are not invoked.

Only two outcomes are candidates: retain for review or eligible for manual retry review. Authorization failures remain retention-only. This is not a durable queue, reviewer authentication, approval quorum, retention/legal-hold lookup, retry, dispatch or deletion.
