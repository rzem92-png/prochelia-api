#!/usr/bin/env python3
"""Read-only inventory of SQL migration numbering; never applies migrations."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATION_DIRS = ("migrations", "migrations-preview-canonical")
KNOWN_COLLISIONS = {
    # Existing main-branch legacy collision: keep visible and block migration release
    # until owners determine which file is canonical; do not silently renumber it.
    ("migrations", "0005"): (
        "0005_payment_processor_schema.sql",
        "0005_payment_runtime_schema.sql",
    ),
}
PATTERN = re.compile(r"^(\d{4})_[a-z0-9][a-z0-9_-]*\.sql$")


def inspect_directory(name: str) -> dict:
    directory = ROOT / name
    files = sorted(p.name for p in directory.glob("*.sql")) if directory.is_dir() else []
    versions: dict[str, list[str]] = {}
    invalid: list[str] = []
    for filename in files:
        match = PATTERN.fullmatch(filename)
        if not match:
            invalid.append(filename)
            continue
        versions.setdefault(match.group(1), []).append(filename)

    duplicates = [
        {"version": version, "files": names,
         "known_collision": (name, version) in KNOWN_COLLISIONS}
        for version, names in sorted(versions.items()) if len(names) > 1
    ]
    ordered = sorted(versions)
    gaps = []
    if ordered:
        numbers = [int(value) for value in ordered]
        gaps = [f"{number:04d}" for number in range(numbers[0], numbers[-1] + 1)
                if f"{number:04d}" not in versions]
    return {
        "directory": name,
        "files": files,
        "count": len(files),
        "duplicates": duplicates,
        "gaps": gaps,
        "invalid_names": invalid,
    }


def build_report() -> dict:
    directories = [inspect_directory(name) for name in MIGRATION_DIRS]
    unexpected = [
        {"directory": item["directory"], **duplicate}
        for item in directories for duplicate in item["duplicates"]
        if not duplicate["known_collision"]
    ]
    unresolved_known = [
        {"directory": item["directory"], **duplicate}
        for item in directories for duplicate in item["duplicates"]
        if duplicate["known_collision"]
    ]
    return {
        "mode": "read-only",
        "migration_directories_are_independent": True,
        "directories": directories,
        "unresolved_known_collisions": unresolved_known,
        "unexpected_collisions": unexpected,
        "release_blocked": bool(unresolved_known or unexpected or
                                any(item["gaps"] or item["invalid_names"]
                                    for item in directories)),
        "warning": "Inventory only. This tool never applies, renumbers, deletes, or edits migrations.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--strict", action="store_true",
                        help="return exit code 2 while any collision, gap, or invalid name remains")
    args = parser.parse_args()
    report = build_report()
    print(json.dumps(report, indent=2, ensure_ascii=False))
    has_issue = report["release_blocked"]
    return 2 if args.strict and has_issue else 0


if __name__ == "__main__":
    raise SystemExit(main())
