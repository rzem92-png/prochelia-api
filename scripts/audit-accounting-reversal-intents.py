#!/usr/bin/env python3
"""Read-only preflight for the unique accounting reversal-intent index.

Open only a local exported SQLite/D1 snapshot. Never mutates schema or rows and
never emits tenant IDs, journal IDs, idempotency keys, or other row values.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path


REQUIRED_COLUMNS = {
    "id", "tenant_id", "entity_id", "currency", "status",
    "journal_code", "source_type", "source_id", "reversal_of_journal_id",
}


def inspect_database(database: Path) -> dict:
    if not database.is_file():
        raise ValueError("DATABASE_FILE_REQUIRED")

    uri = database.resolve().as_uri() + "?mode=ro"
    connection = sqlite3.connect(uri, uri=True)
    try:
        connection.execute("PRAGMA query_only=ON")
        connection.execute("BEGIN")
        tables = {
            row[0] for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            )
        }
        if "accounting_journals" not in tables:
            raise ValueError("ACCOUNTING_JOURNALS_TABLE_REQUIRED")

        columns = {
            row[1] for row in connection.execute(
                'PRAGMA table_info("accounting_journals")'
            )
        }
        missing = sorted(REQUIRED_COLUMNS - columns)
        if missing:
            raise ValueError("ACCOUNTING_JOURNALS_SCHEMA_INCOMPLETE")

        duplicate = connection.execute(
            """
            SELECT COUNT(*) AS groups_count,
                   COALESCE(SUM(intent_count - 1), 0) AS excess_rows
              FROM (
                SELECT reversal_of_journal_id, COUNT(*) AS intent_count
                  FROM accounting_journals
                 WHERE reversal_of_journal_id IS NOT NULL
                 GROUP BY reversal_of_journal_id
                HAVING COUNT(*) > 1
              )
            """
        ).fetchone()

        invalid_intents = connection.execute(
            """
            SELECT COUNT(*)
              FROM accounting_journals AS reversal
              LEFT JOIN accounting_journals AS original
                ON original.id = reversal.reversal_of_journal_id
             WHERE reversal.reversal_of_journal_id IS NOT NULL
               AND (
                 original.id IS NULL
                 OR reversal.tenant_id IS NOT original.tenant_id
                 OR reversal.entity_id IS NOT original.entity_id
                 OR reversal.currency IS NOT original.currency
                 OR original.status IS NOT 'POSTED'
                 OR reversal.journal_code IS NOT 'REVERSAL'
                 OR reversal.source_type IS NOT 'REVERSAL'
                 OR reversal.source_id IS NOT original.id
               )
            """
        ).fetchone()[0]

        duplicate_groups = int(duplicate[0])
        duplicate_excess_rows = int(duplicate[1])
        invalid_intents = int(invalid_intents)
        return {
            "format": "BELYBUZ_ACCOUNTING_REVERSAL_INTENT_PREFLIGHT_V1",
            "read_only": True,
            "no_row_values_emitted": True,
            "duplicate_reversal_groups": duplicate_groups,
            "duplicate_reversal_excess_rows": duplicate_excess_rows,
            "invalid_reversal_intents": invalid_intents,
            "unique_index_ready": duplicate_groups == 0,
            "reversal_reference_integrity": invalid_intents == 0,
            "preflight_passed": duplicate_groups == 0 and invalid_intents == 0,
            "limitations": [
                "Structural preflight only; it does not prove accounting acceptance or historical ownership.",
                "Run only against an approved local snapshot, never against a remote production database.",
                "A passing result does not authorize applying migration 0036 or enabling accounting routes.",
            ],
        }
    finally:
        try:
            connection.rollback()
        finally:
            connection.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", required=True, type=Path)
    args = parser.parse_args()
    try:
        report = inspect_database(args.database)
    except (OSError, ValueError, sqlite3.Error) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}), file=sys.stderr)
        return 2
    print(json.dumps(report, sort_keys=True, indent=2))
    return 0 if report["preflight_passed"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
