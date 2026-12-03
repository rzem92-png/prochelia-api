# Disabled remote workflow references — 2026-12-03

These YAML files are historical reference copies of operational workflows that have been replaced on the active candidate branch by unconditional hard-stop workflows.

They are intentionally stored outside `.github/workflows/` and are not executable GitHub Actions workflows.

## Scope

The archive contains 13 former workflows covering:
- Preview and Production D1 migrations, backups and restores;
- R2 provisioning and backup integrity checks;
- Preview Worker and SUPRA deployments;
- Preview E2E fixture seeding and cleanup;
- read-only D1 comparison and restore-verification jobs.

Two former operational workflows (`deploy-supra-preview-manual.yml` and `preview-directory-e2e-acceptance.yml`) are intentionally not copied into this archive; their historical definitions remain available in the repository history and earlier Draft PR #757. This avoids creating another readily copyable location for deployment credentials and remote fixture operations.

The three former read-only verification workflows were also disabled because the repository is public and their logs, summaries or downloadable artifacts exposed table names and/or row counts. No row-level business data was identified in those report outputs, but schema and volume metadata are not approved for public disclosure.

## Purpose

- Preserve the previous operational safety checks and review history.
- Keep static contract tests for the original migration, backup, restore, deployment, provisioning and verification procedures.
- Permit review of the former workflow logic without re-enabling remote operations.

## Rules

- Never move these files back into `.github/workflows/` without a separate reviewed change.
- Never dispatch, source, or execute commands copied from these archived files.
- Requalification must first recreate local isolated tests and independently verify resource identities, backup integrity, tenant boundaries, restore targets and output confidentiality.
- Remote D1 checks must not publish schema names, row counts, database identifiers or other internal metadata from this public repository.
- Production stays NO-GO until the release gate is explicitly approved.

The active hard-stop contract is tested by `tests/remote-operations-hardstop.test.mjs`.
