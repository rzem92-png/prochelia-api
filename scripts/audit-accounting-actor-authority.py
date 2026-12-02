#!/usr/bin/env python3
"""Read-only preflight for historical accounting journal actor authority.

Open only a local exported SQLite/D1 snapshot. Never mutates schema or rows and
never emits tenant IDs, user IDs, journal IDs, or other row values.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from pathlib import Path

REQUIRED = {
    "users": {"id", "status"},
    "tenant_memberships": {"tenant_id", "user_id", "role", "status"},
    "accounting_journals": {
        "id", "tenant_id", "created_by", "created_at", "status", "posted_by", "posted_at"
    },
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
        if set(REQUIRED) - tables:
            raise ValueError("ACCOUNTING_ACTOR_AUDIT_SCHEMA_INCOMPLETE")

        for table, expected in REQUIRED.items():
            columns = {
                row[1] for row in connection.execute(
                    'PRAGMA table_info("' + table + '")'
                )
            }
            if expected - columns:
                raise ValueError("ACCOUNTING_ACTOR_AUDIT_SCHEMA_INCOMPLETE")

        invalid_creators = int(connection.execute(
            """
            SELECT COUNT(*)
              FROM accounting_journals AS j
              LEFT JOIN users AS u ON u.id = j.created_by
             WHERE u.id IS NULL OR u.status IS NOT 'active'
                OR NOT EXISTS (
                    SELECT 1 FROM tenant_memberships AS m
                     WHERE m.tenant_id = j.tenant_id
                       AND m.user_id = j.created_by
                       AND m.status = 'ACTIVE'
                       AND m.role IN ('OWNER', 'ADMIN', 'BILLING')
                )
            """
        ).fetchone()[0])

        invalid_posters = int(connection.execute(
            """
            SELECT COUNT(*)
              FROM accounting_journals AS j
             WHERE j.status = 'POSTED'
               AND (
                    j.posted_by IS NULL
                    OR j.posted_at IS NULL
                    OR datetime(j.posted_at) IS NULL
                    OR datetime(j.posted_at) > datetime('now')
                    OR j.posted_by = j.created_by
                    OR NOT EXISTS (
                        SELECT 1
                          FROM users AS u
                          JOIN tenant_memberships AS m
                            ON m.user_id = u.id
                         WHERE u.id = j.posted_by
                           AND u.status = 'active'
                           AND m.tenant_id = j.tenant_id
                           AND m.status = 'ACTIVE'
                           AND m.role IN ('OWNER', 'ADMIN')
                    )
               )
            """
        ).fetchone()[0])

        invalid_posting_chronology = int(connection.execute(
            """
            SELECT COUNT(*)
              FROM accounting_journals
             WHERE status = 'POSTED'
               AND (
                    datetime(created_at) IS NULL
                    OR datetime(posted_at) IS NULL
                    OR datetime(posted_at) < datetime(created_at)
               )
            """
        ).fetchone()[0])

        invalid_draft_evidence = int(connection.execute(
            """
            SELECT COUNT(*)
              FROM accounting_journals
             WHERE status = 'DRAFT'
               AND (posted_by IS NOT NULL OR posted_at IS NOT NULL)
            """
        ).fetchone()[0])

        invalid_status = int(connection.execute(
            """
            SELECT COUNT(*)
              FROM accounting_journals
             WHERE status IS NULL OR status NOT IN ('DRAFT', 'POSTED')
            """
        ).fetchone()[0])

        passed = (
            invalid_creators == 0
            and invalid_posters == 0
            and invalid_posting_chronology == 0
            and invalid_draft_evidence == 0
            and invalid_status == 0
        )
        return {
            "format": "BELYBUZ_ACCOUNTING_ACTOR_AUTHORITY_PREFLIGHT_V1",
            "read_only": True,
            "no_row_values_emitted": True,
            "invalid_creator_rows": invalid_creators,
            "invalid_poster_rows": invalid_posters,
            "drafts_with_posting_evidence": invalid_draft_evidence,
            "invalid_posting_chronology_rows": invalid_posting_chronology,
            "unknown_status_rows": invalid_status,
            "creator_authority_integrity": invalid_creators == 0,
            "poster_authority_and_separation_of_duties": invalid_posters == 0,
            "draft_posting_evidence_integrity": invalid_draft_evidence == 0,
            "posting_chronology_integrity": invalid_posting_chronology == 0,
            "status_integrity": invalid_status == 0,
            "preflight_passed": passed,
            "limitations": [
                "Structural preflight only; it does not prove accounting acceptance or historical ownership.",
                "Run only against an approved local snapshot, never against a remote database.",
                "A passing result does not authorize applying migrations or enabling accounting routes.",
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
