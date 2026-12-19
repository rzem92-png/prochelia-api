import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from verify_empty_restore_target import (  # noqa: E402
    RestoreTargetGuardError,
    extract_schema_object_count,
    verify_empty_restore_target,
)


class RestoreTargetGuardTests(unittest.TestCase):
    def test_empty_application_schema_is_allowed(self):
        payload = [{"results": [{"app_schema_object_count": 0}]}]
        self.assertEqual(verify_empty_restore_target(payload), 0)

    def test_existing_application_schema_is_refused(self):
        payload = [{"results": [{"app_schema_object_count": 2}]}]
        with self.assertRaisesRegex(RestoreTargetGuardError, "refusing overwrite"):
            verify_empty_restore_target(payload)

    def test_nested_wrangle_result_is_supported(self):
        payload = {"result": [{"results": [{"app_schema_object_count": 0}]}]}
        self.assertEqual(extract_schema_object_count(payload), 0)

    def test_missing_count_fails_closed(self):
        with self.assertRaisesRegex(RestoreTargetGuardError, "unambiguous"):
            extract_schema_object_count({"result": [{"results": []}]})

    def test_duplicate_counts_fail_closed(self):
        payload = {"a": {"app_schema_object_count": 0}, "b": {"app_schema_object_count": 0}}
        with self.assertRaisesRegex(RestoreTargetGuardError, "unambiguous"):
            extract_schema_object_count(payload)

    def test_boolean_is_not_accepted_as_an_integer(self):
        with self.assertRaisesRegex(RestoreTargetGuardError, "valid non-negative integer"):
            extract_schema_object_count({"app_schema_object_count": True})

    def test_negative_count_fails_closed(self):
        with self.assertRaisesRegex(RestoreTargetGuardError, "valid non-negative integer"):
            extract_schema_object_count({"app_schema_object_count": -1})

    def test_float_count_fails_closed(self):
        with self.assertRaisesRegex(RestoreTargetGuardError, "valid non-negative integer"):
            extract_schema_object_count({"app_schema_object_count": 0.0})


if __name__ == "__main__":
    unittest.main()
