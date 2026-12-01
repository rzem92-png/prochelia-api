# ORBIT settlement event append/replay contract

This is a pure prototype for the event boundary. It is not a ledger, does not persist, and is not proof of actual usage.

## Accepted transition
The reservation must already be in a terminal state matching the candidate event (`consumed`, `released`, or `expired`) with the same version and tenant/owner/reservation identity. The guard returns `append` only when no settlement event exists; a structurally valid exact event replay returns `replay`; a different event for the same terminal reservation returns opaque `conflict`.

## Event allowlist
`eventId,reservationId,tenantId,ownerId,version,type,actorRole,actorId,createdAtMs,actual,overrun`. Exact shape, bounded IDs, safe version/time, actor-role/type pairing and payload rules are checked. Owner release requires actorId=ownerId. Consumed usage requires a structured actual amount. Release/expiry have null actual and overrun=false.

## Scope and integrity
A snapshot is limited to one settlement event per reservation; duplicate/multiple records, malformed records, cross-scope values, mismatched terminal status/version, inherited/accessor/proxy values fail closed. Event IDs must additionally be globally unique in the database.

## Required atomic integration
Within one transaction, revalidate authenticated actor and owner/tenant membership; compare-and-swap reservation version; persist the terminal reservation and immutable event; enforce unique event ID and reservation/version; race-safe re-read on conflict. Never trust a client-supplied event, role, time, actual usage or overrun flag. Actual usage must originate from a verified metering source. Retain the audit event per privacy/retention policy.

## Non-goals
No D1, route, auth, metering, billing, AI/tool execution, scheduled expiry, payment, build, deployment or Production changes.
