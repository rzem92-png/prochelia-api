# BELYBUZ — migration lineage audit

## Scope

The API repository currently contains two separate SQL migration trees:

- `migrations/`: the default migration directory beside the production Wrangler configuration.
- `migrations-preview-canonical/`: the directory explicitly selected by `wrangler.preview-migrations.jsonc` for Preview migration work.

They are independent histories. Do not concatenate them, infer equivalence from matching filenames, or apply one tree to the other environment.

## Current finding

The legacy `migrations/` directory contains two files with version prefix `0005`:

- `0005_payment_processor_schema.sql`
- `0005_payment_runtime_schema.sql`

The Preview canonical tree has a unique, contiguous sequence from `0000` through `0022` on the audited baseline. The duplicate legacy prefix is an unresolved release blocker, not an instruction to delete or renumber either file.

## Guardrail

Run:

```sh
python scripts/audit-migration-lineage.py
python -m unittest tests/test_migration_lineage_audit.py
python scripts/audit-migration-lineage.py --strict
```

The report is read-only. The ordinary invocation emits JSON and exits successfully so CI can publish the known finding; `--strict` exits with code 2 while any collision, gap, or invalid filename remains. No command in this audit applies a migration.

## Required resolution before a migration release

1. Establish which migration history was actually applied to each D1 database using authoritative migration metadata and deployment records.
2. Compare the full SQL contents and dependency assumptions of both `0005` files.
3. Select a forward-only, additive remediation for each environment; preserve applied history.
4. Test the resulting full sequence on disposable SQLite/D1 copies, including fresh install and upgrade from the real prior schema.
5. Obtain explicit review and approval before any remote migration.

Unknown migration history is a NO-GO, not a pass.
