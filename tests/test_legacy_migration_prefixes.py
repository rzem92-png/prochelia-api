#!/usr/bin/env python3
"""Guard the known legacy migration-prefix collision without silently renumbering history."""
from collections import defaultdict
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"
PREFIX = re.compile(r"^(\\d{4})_[a-z0-9_]+\\.sql$")

EXPECTED_COLLISION = {
    "0005": {
        "0005_payment_processor_schema.sql",
        "0005_payment_runtime_schema.sql",
    }
}

files = sorted(path.name for path in MIGRATIONS.glob("*.sql"))
assert files, "No legacy migrations found"

by_prefix = defaultdict(set)
for name in files:
    match = PREFIX.fullmatch(name)
    assert match, f"Unexpected legacy migration filename format: {name}"
    by_prefix[match.group(1)].add(name)

actual_collisions = {prefix: names for prefix, names in by_prefix.items() if len(names) > 1}
assert actual_collisions == EXPECTED_COLLISION, (
    "Legacy migration prefix collisions changed. Reconcile history explicitly; "
    f"expected={EXPECTED_COLLISION}, actual={actual_collisions}"
)

print("PASS: legacy migration numbering collision is unchanged and explicitly allowlisted.")
