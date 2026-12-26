import hashlib
import hmac
import sys
import unittest
import os
import tempfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


class ScannerContractTests(unittest.TestCase):
    def test_container_image_targets_eu_registry(self):
        config = Path(__file__).resolve().parents[1] / "wrangler.jsonc"
        self.assertRegex(config.read_text(), r'"jurisdictions"\\s*:\\s*\\[\\s*"eu"\\s*\\]')

    def test_signature_database_fingerprint_is_labeled_as_metadata_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "main.cvd").write_bytes(b"main signatures")
            daily = root / "daily.cvd"
            daily.write_bytes(b"daily signatures")
            updated = daily.stat().st_mtime
            with patch.object(server, "Path", return_value=root), patch.object(server.time, "time", return_value=updated + 1):
                version, _updated_at, _timestamp = server.database_metadata()
            self.assertTrue(version.startswith("clamav-db-metadata-sha256:"))

    def test_signature_database_metadata_rejects_stale_daily_database(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "main.cvd").write_bytes(b"main signatures")
            daily = root / "daily.cvd"
            daily.write_bytes(b"daily signatures")
            updated = daily.stat().st_mtime
            with patch.object(server, "Path", return_value=root), patch.object(server.time, "time", return_value=updated + 24 * 60 * 60 + 1):
                with self.assertRaisesRegex(RuntimeError, "SIGNATURE_DATABASE_STALE"):
                    server.database_metadata()

    def test_signature_database_metadata_rejects_future_timestamp(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "main.cvd").write_bytes(b"main signatures")
            daily = root / "daily.cvd"
            daily.write_bytes(b"daily signatures")
            updated = daily.stat().st_mtime
            with patch.object(server, "Path", return_value=root), patch.object(server.time, "time", return_value=updated - 61):
                with self.assertRaisesRegex(RuntimeError, "SIGNATURE_DATABASE_STALE"):
                    server.database_metadata()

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

    def test_clamav_limit_exceeded_is_never_clean(self):
        class FakeSocket:
            def __init__(self, reply):
                self.reply = reply
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def settimeout(self, _timeout):
                pass
            def sendall(self, _data):
                pass
            def recv(self, _size):
                reply, self.reply = self.reply, b""
                return reply

        cases = [
            (b"stream: OK\0", "CLEAN"),
            (b"stream: OK", "ERROR"),
            (b"stream: Eicar-Test-Signature FOUND\0", "MALICIOUS"),
            (b"stream: Heuristics.Limits.Exceeded.MaxScanSize FOUND\0", "ERROR"),
            (b"stream: Heuristics.Encrypted.PDF FOUND\0", "ERROR"),
        ]
        for reply, expected in cases:
            with self.subTest(expected=expected):
                with patch.object(server.socket, "create_connection", return_value=FakeSocket(reply)):
                    self.assertEqual(server.clamd_scan([b"test"]), expected)

    def test_scan_deadline_is_absolute_not_reset_for_each_socket_read(self):
        with patch.object(server.time, "monotonic", return_value=100.0):
            self.assertEqual(server.remaining_seconds(105.0), 5.0)
            with self.assertRaises(TimeoutError):
                server.remaining_seconds(99.0)
            with patch.object(server.socket, "create_connection") as connect:
                with self.assertRaises(TimeoutError):
                    server.clamd_scan([b"data"], deadline=99.0)
                connect.assert_not_called()

    def test_rejects_ambiguous_or_unsupported_transfer_encoding(self):
        self.assertTrue(server.is_chunked_request("chunked", None))
        self.assertFalse(server.is_chunked_request("", "12"))
        for transfer, content_length, expected in [
            ("gzip, chunked", None, "UNSUPPORTED_TRANSFER_ENCODING"),
            ("chunked", "12", "AMBIGUOUS_REQUEST_FRAMING"),
            ("identity", "12", "UNSUPPORTED_TRANSFER_ENCODING"),
        ]:
            with self.subTest(transfer=transfer, content_length=content_length):
                with self.assertRaisesRegex(ValueError, expected):
                    server.is_chunked_request(transfer, content_length)

    def test_declared_mime_is_not_used_for_detection(self):
        self.assertNotEqual(server.detect_mime(b"%PDF-1.7"), "image/jpeg")


if __name__ == "__main__":
    unittest.main()
