# Disabled remote workflow references — 2026-12-03

These YAML files are historical reference copies of operational workflows that have been replaced on the active branch by unconditional hard-stop workflows.

They are intentionally stored outside `.github/workflows/` and are not executable GitHub Actions workflows.

Purpose:
- Preserve the previous operational safety checks and review history.
- Keep static contract tests for the original migration, backup, restore, deployment and provisioning procedures.
- Permit review of the former workflow logic without re-enabling remote operations.

Rules:
- Never move these files back into `.github/workflows/` without a separate reviewed change.
- Never dispatch, source, or execute commands copied from these archived files.
- Requalification must first recreate local isolated tests and independently verify resource identities, backup integrity, tenant boundaries, and restore targets.
- Production stays NO-GO until the release gate is explicitly approved.

The active hard-stop contract is tested by `tests/remote-operations-hardstop.test.mjs`.
