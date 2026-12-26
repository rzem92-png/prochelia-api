# Nexus Quantum — dedicated assistant for Nexus Supra

## Purpose
Nexus Quantum is a dedicated orchestration and quality-assurance assistant to Nexus Supra. It prioritizes and validates bounded work items, quarantines unknown work, applies retry timing, and reports what should be reviewed by Nexus Supra and specialist agents.

## 24/7 operating model
Cloudflare Workers are event-driven, not permanently running processes. The intended always-available model is a scheduled Worker plus a Durable Object coordinator:
- Cron Trigger wakes the coordinator on a bounded cadence.
- Durable Object serializes state transitions and uses alarms for retry/lease expiry.
- Every tick processes a bounded batch; expired leases can be reclaimed.
- Failures use bounded exponential backoff; repeated failures are quarantined and surfaced.
- Monitoring/alerts must report missed ticks, repeated failures, queue age and dead-letter count.

This PR supplies the deterministic policy layer only. It does not claim that a 24/7 runtime has been provisioned or deployed.

## Roles
- Nexus Supra: central decision owner and final arbiter.
- Nexus Quantum: independent technical co-pilot, prioritization, consistency checks and quality gate.
- Specialist agents: security, QA, data/recovery, compliance and development.

## Security boundaries
- Only explicit allowlisted task types are accepted.
- Tenant context is mandatory; no cross-tenant task inference.
- Task payloads must currently be absent or empty; non-empty payloads are rejected until each task type has a reviewed, strictly bounded metadata schema. Never accept arbitrary nested objects, customer data, secrets, URLs, commands or tool instructions.
- Unknown task types are quarantined.
- This module never executes tasks and always returns `executionAllowed: false`.
- No production access, payment authority, destructive actions, D1 restore, deployment, secret access or customer-data access.
- Human approval and existing Nexus Supra risk assessment remain mandatory for sensitive actions.

## Next integration steps
1. Implement the Durable Object adapter with atomic enqueue/claim/ack and lease recovery.
2. Connect Cron Trigger and DO alarms in the dedicated Nexus Supra Worker.
3. Add tenant-scoped persistent queue storage and append-only audit events.
4. Add health endpoints, alerting and dead-letter handling.
5. Test duplicate delivery, concurrency, restart recovery, clock skew, queue saturation and tenant isolation.
6. Deploy to Preview only after independent review; Production remains blocked until all existing BELYBUZ gates pass.

## Availability statement
“24/7” means the platform can wake and recover work continuously through event-driven triggers; it does not mean a model instance stays continuously awake. Availability depends on Cloudflare service limits, configuration, monitoring and incident response.
