# Supra tool factory — sandbox-only approval gate

Pure gate prototype only. It never builds, invokes, deploys or releases a tool.

## Request boundary
A candidate must be owner+tenant scoped, have a valid request ID and versioned spec fingerprint, be `approved_for_sandbox`, and request only `sandbox` mode. Actor context must be server-trusted, same-tenant and a `tool_reviewer` whose user identity matches the evidence reviewer.

## Capability allowlist
Sandbox-safe capabilities only: `text_transform`, `compute`, `image_analysis_mock`, `file_read_mock`, `public_data_lookup_mock`. The gate rejects forbidden and non-allowlisted request capabilities, and rejects a policy whose own allowlist contains unsafe capability names. No external API/network, secrets, payment, storage, deployment, production or real tool execution.

## Budget and evidence
Currency and safe integer cost/unit/duration estimates are checked against explicit policy caps. Approval evidence must include the exact reviewed spec fingerprint, sandbox isolation, test pass, dependency audit, privacy review, security review and budget bound. Any request fingerprint change invalidates the approval. Review time must be trusted, not future, and within policy freshness.

## Output
`sandbox_candidate_approved` means only that the candidate may proceed to a separately controlled review step. It always reports `executionAllowed=false` and `releaseEligible=false`. A later build runner must be isolated, resource-bounded, approval-gated and non-production; a separate human release gate is mandatory.

## Non-goals
No build, AI/tool invocation, network access, secrets, storage, auth implementation, route, D1, cron, payments, deployment or Production change.
