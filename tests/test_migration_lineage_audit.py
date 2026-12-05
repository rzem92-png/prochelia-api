import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "migration_lineage_audit", ROOT / "scripts" / "audit-migration-lineage.py"
)
AUDIT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(AUDIT)


class MigrationLineageAuditTests(unittest.TestCase):
    def test_preview_canonical_chain_has_unique_contiguous_versions(self):
        preview = AUDIT.inspect_directory("migrations-preview-canonical")
        self.assertEqual(preview["duplicates"], [])
        self.assertEqual(preview["gaps"], [])
        self.assertEqual(preview["invalid_names"], [])

    def test_legacy_migration_collision_is_explicitly_reported(self):
        legacy = AUDIT.inspect_directory("migrations")
        collision = [item for item in legacy["duplicates"]
                     if item["version"] == "0005"]
        self.assertEqual(len(collision), 1)
        self.assertTrue(collision[0]["known_collision"])
        self.assertEqual(
            collision[0]["files"],
            ["0005_payment_processor_schema.sql",
             "0005_payment_runtime_schema.sql"],
        )

    def test_release_report_keeps_known_collision_as_no_go(self):
        report = AUDIT.build_report()
        self.assertTrue(report["release_blocked"])
        self.assertEqual(report["unexpected_collisions"], [])
        self.assertEqual(len(report["unresolved_known_collisions"]), 1)
        self.assertTrue(report["migration_directories_are_independent"])


if __name__ == "__main__":
    unittest.main()
