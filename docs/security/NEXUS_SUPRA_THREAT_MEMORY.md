# Nexus Supra — threat memory and correlation

**Status: isolated pure-function implementation with regression tests. No production telemetry connection or persistence is enabled.**

## Implemented

- Correlation of up to 200 minimized security event records per evaluation.
- Strict allowlisted event codes, severities, field schemas and count bounds.
- Exact tenant matching; a cross-tenant event rejects the complete batch.
- 24-hour event window; stale, future and malformed timestamps are rejected.
- Aggregation by signal type, recurrence detection, deterministic priority level and human handling recommendation.
- Event identifiers are not returned in the aggregate output.
- Hash-linked audit checkpoint builder over minimized metadata, with sequence and previous-checkpoint linkage.
- Regression tests for tenant boundary, malformed inputs, time bounds, recurrence, critical escalation, deterministic hashing and checkpoint linkage.

## Important boundaries

This is bounded correlation logic, not persistent memory, a SIEM, anomaly-trained machine learning, an immutable ledger or proof that an incident occurred. No raw customer content, credentials, personal identifiers or arbitrary instruction text is accepted. No data is stored or transmitted by this module.

A hash chain alone does not make records immutable. A privileged actor who can rewrite all records and hashes can rewrite the chain. For meaningful tamper evidence, each checkpoint hash must be signed or otherwise anchored in a separately administered immutable destination, with key custody, access controls, retention and restore procedures independently reviewed.

## Integration sequence

1. Build telemetry adapters that expose only enumerated metadata and enforce tenant filters before this module is called.
2. Persist only minimized event records under a documented retention schedule, with tenant-scoped access controls and deletion/legal holds.
3. Export checkpoint hashes to an independently administered immutable destination and alert on sequence gaps.
4. Add a human-operated incident workflow with evidence, ownership, acknowledgement, closure and post-incident review.
5. Add any automated containment only as a separate allowlisted service with action-bound approval, rate limits, blast-radius limits, kill switch and rollback.

No automatic account suspension, permission changes, payment action, data deletion, network operation or production deployment is implemented here.
