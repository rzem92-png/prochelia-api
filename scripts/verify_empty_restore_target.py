#!/usr/bin/env python3
"""Fail-closed preflight for an isolated D1 restore target."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any


class RestoreTargetGuardError(ValueError):
    """Raised when the target schema cannot be proven empty."""


def extract_schema_object_count(payload: Any) -> int:
    counts: list[Any] = []

    def walk(value: Any) -> None:
        if isinstance(value, dict):
            if "app_schema_object_count" in value:
                counts.append(value["app_schema_object_count"])
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(payload)
    if len(counts) != 1:
        raise RestoreTargetGuardError(
            "Could not establish an unambiguous application schema object count."
        )

    count = counts[0]
    # bool is a subclass of int in Python; require an exact integer.
    if type(count) is not int or count < 0:
        raise RestoreTargetGuardError(
            "Application schema object count is not a valid non-negative integer."
        )
    return count


def verify_empty_restore_target(payload: Any) -> int:
    count = extract_schema_object_count(payload)
    if count != 0:
        raise RestoreTargetGuardError(
            "Target already contains " + str(count) + " application schema objects; refusing overwrite."
        )
    return count


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if len(args) != 1:
        print("::error::Expected the path to the Wrangler pre-restore JSON output.")
        return 2

    try:
        payload = json.loads(Path(args[0]).read_text(encoding="utf-8"))
        count = verify_empty_restore_target(payload)
    except (OSError, json.JSONDecodeError, RestoreTargetGuardError) as error:
        print("::error::" + str(error) + " No remote write performed.")
        return 1

    print("PASS: isolated D1 has " + str(count) + " application schema objects; restore may proceed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
