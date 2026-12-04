# Nexus Supra — first deterministic core engine

**Status: isolated implementation and regression tests; not connected to production request routing.**

## What exists in this increment

- A deterministic server-side policy gate with a fixed, versioned allowlist.
- Trusted-context checks for authenticated/active service identity, actor, role and tenant.
- Default-deny behavior for unknown tools, cross-tenant scope mismatch, unknown input fields and invalid signal data.
- Two read-only analysis capabilities: posture snapshot authorization and bounded threat-signal triage.
- Canonical request hashing for trace correlation; no raw signal text, credentials or model prompt is accepted.
- Explicit capability declaration: no network access, secret access, financial authority, production authority or execution.

## Threat triage semantics

The evaluator accepts only a small enumerated set of signal codes, severity values and bounded integer counts. It emits a deterministic priority level and a human-handling recommendation. The score is a prioritization heuristic, not a calibrated probability of compromise. A critical signal recommends immediate human incident response; it does not autonomously block accounts, change permissions or modify data.

## Non-goals and integration gates

This module is not a quantum computer, a foundation model, a cryptographic implementation, a complete SIEM, or an autonomous remediation agent. It has no database, network, filesystem, shell, browser, payment or deployment adapter. It must not be exposed as a public route until the caller derives identity and tenant scope from trusted authentication and the complete route is covered by authorization, abuse, privacy and cross-tenant tests.

Next integration stages, each requiring separate review and tests:

1. Connect read-only telemetry adapters using strict schemas and tenant filters enforced before retrieval.
2. Add append-only decision evidence and external tamper-evident checkpoints.
3. Add a human-reviewed incident workflow with explicit action-bound approvals.
4. Add isolated, allowlisted remediation adapters only after independent security review, kill-switch and rollback tests.
5. Evaluate post-quantum primitives only through reviewed libraries and managed key custody; never implement cryptography in the model or policy core.

No production deployment, migration, secret change, payment operation or autonomous execution is enabled by this increment.
