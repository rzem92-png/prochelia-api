# Nexus Supra internal engine

## Purpose

The internal engine is a deterministic policy and risk-assessment module owned by BELYBUZ. It is designed to run inside the API Worker and does not require an external AI provider to make its rule-based decisions.

## Modules and boundaries

The first implementation provides the shared decision core for the security, fraud, files, recovery, business, and compliance domains. Domain-specific detectors can submit bounded signals to this core. Signals are evidence inputs, not executable instructions.

## Decision contract

- Missing actor or tenant context: fail closed.
- Unsupported domain/action or malformed input: fail closed.
- Unknown signals: critical risk and block.
- Low risk: monitor only.
- Medium risk: manual review.
- High or critical risk: block and require approval.
- Every assessment has `executionAllowed: false`.

The engine never performs a payment, payout, file scan, database restore, tenant mutation, or other business action. Approval records are not execution permission.

## Audit

When explicitly called by a trusted server handler, `recordNexusSupraAssessment` appends minimal metadata to the existing `supra_audit_events` table. It does not store raw payloads, file contents, personal data, or secrets. An audit write failure is returned as an error so callers can fail closed.

## Security limitations

This module is not an antivirus engine, malware signature database, anomaly-trained ML model, or autonomous action executor. File integrity and MIME checks, ClamAV scanning, tenant authorization, approval workflows, and recovery verification remain separate controls. Do not describe a file as malware-free based only on this engine.

## Integration gate

The module is intentionally not exposed as a public route and is not deployed by this change. Before runtime integration, add authenticated server-side callers, tenant ownership checks, rate limits, audit schema readiness checks, and integration tests against an isolated Preview D1. Production remains disabled until independent security review and full end-to-end validation.
