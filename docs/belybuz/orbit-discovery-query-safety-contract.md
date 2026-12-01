# ORBIT discovery query safety & budget preflight

A non-duplicative, pure preflight for creator-supplied discovery queries. It protects search before any future service executes.

- Unicode normalization, bounded query size and term count.
- Rejects control characters, obvious email/phone contact data, duplicate filters and sensitive-attribute filters.
- Exact tenant and purpose binding; creator-only actor.
- Snapshot quota, daily units, bounded window and 1-second cooldown checks.
- Fail-closed shape/accessor/proxy defenses.

This returns a normalized candidate only. No search, matching, ranking, profile disclosure, AI, storage or execution. Integration must use atomic server-side quotas, abuse monitoring, query redaction, data minimization, consent recheck, and never trust client-provided budget snapshots.
