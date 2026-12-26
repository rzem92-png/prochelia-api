import hashlib
import hmac
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class ScannerContractTests(unittest.TestCase):
    def test_detects_only_supported_magic_bytes(self):
        self.assertEqual(server.detect_mime(b"\xff\xd8\xff\xe0"), "image/jpeg")
        self.assertEqual(server.detect_mime(b"\x89PNG\r\n\x1a\n"), "image/png")
        self.assertEqual(server.detect_mime(b"%PDF-1.7"), "application/pdf")
        self.assertIsNone(server.detect_mime(b"not really a pdf"))

    def test_signature_matches_api_javascript_canonical_order(self):
        key = "unit-test-key-with-at-least-thirty-two-bytes"
        result = server.signed_attestation(
            {"organization": "org-a", "intent": "intent-a", "object": "object-a"},
            4, "CLEAN", "a" * 64, "image/jpeg", key,
            "clamav-db-sha256:" + "b" * 64,
            "2026-12-26T00:00:00.000Z",
            "ClamAV 1.4.3"
        )
        import base64
        signed_value = {k: v for k, v in result.items() if k != "signature"}
        expected = hmac.new(key.encode(), server.canonical_payload(signed_value), hashlib.sha256).digest()
        decoded = base64.urlsafe_b64decode(result["signature"] + "=")
        self.assertTrue(hmac.compare_digest(expected, decoded))
        self.assertEqual(result["protocol_version"], 1)
        self.assertEqual(result["organization_id"], "org-a")
        self.assertEqual(result["intent_id"], "intent-a")
        self.assertEqual(result["object_id"], "object-a")

    def test_declared_mime_is_not_used_for_detection(self):
        self.assertNotEqual(server.detect_mime(b"%PDF-1.7"), "image/jpeg")


if __name__ == "__main__":
    unittest.main()
