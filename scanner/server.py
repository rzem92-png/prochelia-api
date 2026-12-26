#!/usr/bin/env python3
"""Private, fail-closed ClamAV evidence scanner for BELYBUZ Preview.

HTTP chunk framing is parsed strictly and trailer metadata is bounded.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import socket
import struct
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8080
CLAMD_HOST = "127.0.0.1"
CLAMD_PORT = 3310
MAX_EVIDENCE_BYTES = 10 * 1024 * 1024
MAX_SCAN_SECONDS = 20
ALLOWED_MIME = {"image/jpeg", "image/png", "application/pdf"}
ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
SHA_RE = re.compile(r"^[a-f0-9]{64}$")
CONTENT_LENGTH_RE = re.compile(r"^[0-9]{1,10}$")
CHUNK_SIZE_RE = re.compile(rb"^[0-9A-Fa-f]{1,16}\r\n$")
TRAILER_RE = re.compile(rb"^[!#$%&'*+.^_`|~0-9A-Za-z-]+:[\t\x20-\x7e]*\r\n$")
MAX_CHUNK_TRAILER_BYTES = 8192
MAX_CHUNK_TRAILER_LINES = 32
FORBIDDEN_TRAILERS = {b"content-length", b"transfer-encoding", b"host", b"trailer"}
SCAN_SLOTS = threading.BoundedSemaphore(2)


def utc_iso(timestamp: float | None = None) -> str:
    value = datetime.fromtimestamp(timestamp or time.time(), timezone.utc)
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def detect_mime(prefix: bytes) -> str | None:
    if prefix.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if prefix.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if b"%PDF-" in prefix[:1024]:
        return "application/pdf"
    return None


def database_metadata() -> tuple[str, str, float]:
    root = Path("/var/lib/clamav")
    files = sorted([*root.glob("*.cvd"), *root.glob("*.cld")])
    if not files:
        raise RuntimeError("SIGNATURE_DATABASE_MISSING")
    daily_files = [*root.glob("daily.cvd"), *root.glob("daily.cld")]
    if not daily_files:
        raise RuntimeError("DAILY_SIGNATURE_DATABASE_MISSING")
    newest = max(daily_files, key=lambda p: p.stat().st_mtime)
    updated = newest.stat().st_mtime
    if time.time() - updated > 24 * 60 * 60 or updated > time.time() + 60:
        raise RuntimeError("SIGNATURE_DATABASE_STALE")
    fingerprint = hashlib.sha256()
    for path in files:
        stat = path.stat()
        fingerprint.update(f"{path.name}:{stat.st_size}:{stat.st_mtime_ns};".encode())
    return "clamav-db-metadata-sha256:" + fingerprint.hexdigest(), utc_iso(updated), updated


def engine_version() -> str:
    # ClamAV exposes its engine version through the clamd VERSION protocol.
    with socket.create_connection((CLAMD_HOST, CLAMD_PORT), timeout=2) as sock:
        sock.settimeout(2)
        sock.sendall(b"zVERSION\0")
        result = sock.recv(256).decode("ascii", "replace").strip("\0\r\n ")
    if not result.startswith("ClamAV "):
        raise RuntimeError("CLAMAV_VERSION_UNAVAILABLE")
    return result


def single_header(headers, name: str) -> str | None:
    """Reject duplicate framing headers rather than trusting parser-specific precedence."""
    values = headers.get_all(name, [])
    if len(values) > 1:
        raise ValueError("DUPLICATE_REQUEST_FRAMING_HEADER")
    return values[0] if values else None


def parse_content_length(value: str) -> int:
    """Accept only a bounded decimal Content-Length field value."""
    if not CONTENT_LENGTH_RE.fullmatch(value):
        raise ValueError("INVALID_CONTENT_LENGTH")
    return int(value, 10)


def is_chunked_request(transfer_encoding: str, content_length: str | None) -> bool:
    transfer = (transfer_encoding or "").strip().lower()
    if transfer not in ("", "chunked"):
        raise ValueError("UNSUPPORTED_TRANSFER_ENCODING")
    if transfer == "chunked" and content_length is not None:
        raise ValueError("AMBIGUOUS_REQUEST_FRAMING")
    return transfer == "chunked"


def parse_chunk_size_line(line: bytes) -> int:
    """Parse only canonical hexadecimal chunk sizes; reject whitespace, signs and extensions."""
    if not CHUNK_SIZE_RE.fullmatch(line):
        raise ValueError("INVALID_CHUNK_SIZE")
    return int(line[:-2], 16)


def consume_chunk_trailers(read_line) -> None:
    """Consume bounded, syntactically valid trailers without accepting framing overrides."""
    total = 0
    count = 0
    while True:
        line = read_line(MAX_CHUNK_TRAILER_BYTES + 1)
        if not line:
            raise ValueError("PARTIAL_CHUNKED_TRAILERS")
        total += len(line)
        count += 1
        if total > MAX_CHUNK_TRAILER_BYTES or count > MAX_CHUNK_TRAILER_LINES:
            raise ValueError("CHUNK_TRAILERS_TOO_LARGE")
        if line == b"\r\n":
            return
        if not TRAILER_RE.fullmatch(line):
            raise ValueError("INVALID_CHUNK_TRAILER")
        name = line.split(b":", 1)[0].lower()
        if name in FORBIDDEN_TRAILERS:
            raise ValueError("INVALID_CHUNK_TRAILER")


def remaining_seconds(deadline: float) -> float:
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError("SCAN_DEADLINE_EXCEEDED")
    return remaining


def clamd_scan(chunks, deadline: float | None = None):
    """Send bounded chunks to clamd using INSTREAM under one absolute deadline."""
    deadline = deadline if deadline is not None else time.monotonic() + MAX_SCAN_SECONDS
    remaining_seconds(deadline)
    with socket.create_connection((CLAMD_HOST, CLAMD_PORT), timeout=remaining_seconds(deadline)) as sock:
        sock.settimeout(remaining_seconds(deadline))
        sock.sendall(b"zINSTREAM\0")
        for chunk in chunks:
            if not chunk:
                continue
            sock.settimeout(remaining_seconds(deadline))
            sock.sendall(struct.pack("!I", len(chunk)))
            sock.settimeout(remaining_seconds(deadline))
            sock.sendall(chunk)
        sock.settimeout(remaining_seconds(deadline))
        sock.sendall(struct.pack("!I", 0))
        reply = bytearray()
        terminated = False
        while len(reply) < 1024:
            sock.settimeout(remaining_seconds(deadline))
            part = sock.recv(256)
            if not part:
                break
            reply.extend(part)
            if b"\0" in part:
                terminated = True
                break
    if not terminated:
        return "ERROR"
    text = bytes(reply).decode("utf-8", "replace").strip("\0\r\n ")
    if "Heuristics.Limits.Exceeded" in text or "Heuristics.Encrypted" in text:
        return "ERROR"
    if text.endswith(": OK"):
        return "CLEAN"
    if text.endswith(" FOUND"):
        return "MALICIOUS"
    return "ERROR"


def canonical_payload(attestation: dict) -> bytes:
    ordered = [
        attestation["protocol_version"], attestation["organization_id"],
        attestation["intent_id"], attestation["object_id"], attestation["size_bytes"],
        attestation["verdict"], attestation["sha256"], attestation["detected_mime"],
        attestation["scanner_name"], attestation["scanner_version"],
        attestation["engine_version"], attestation["signature_database_version"],
        attestation["signature_database_updated_at"], attestation["scanned_at"],
    ]
    return json.dumps(ordered, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def signed_attestation(headers, size, verdict, digest, mime, key, db_version, db_updated, engine):
    value = {
        "protocol_version": 1,
        "organization_id": headers["organization"],
        "intent_id": headers["intent"],
        "object_id": headers["object"],
        "size_bytes": size,
        "verdict": verdict,
        "sha256": digest,
        "detected_mime": mime,
        "scanner_name": "ClamAV",
        "scanner_version": "belybuz-clamav-worker-1",
        "engine_version": engine,
        "signature_database_version": db_version,
        "signature_database_updated_at": db_updated,
        "scanned_at": utc_iso(),
    }
    signature = hmac.new(key.encode("utf-8"), canonical_payload(value), hashlib.sha256).digest()
    value["signature"] = base64.urlsafe_b64encode(signature).decode("ascii").rstrip("=")
    return value


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "BELYBUZ-Scanner"
    sys_version = ""

    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def log_message(self, _format, *_args):
        # Never log client data, identifiers, object metadata, or evidence details.
        return

    def send_json(self, status, value, close=True):
        body = json.dumps(value, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if close:
            self.send_header("Connection", "close")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass
        if close:
            self.close_connection = True

    def do_GET(self):
        if self.path != "/health":
            self.send_json(404, {"ok": False, "error": "NOT_FOUND"})
            return
        try:
            database_metadata()
            engine_version()
            self.send_json(200, {"ok": True, "scanner": "ready"})
        except Exception:
            self.send_json(503, {"ok": False, "error": "SCANNER_NOT_READY"})

    def do_POST(self):
        if self.path != "/v1/scan":
            self.send_json(404, {"ok": False, "error": "NOT_FOUND"})
            return
        if not SCAN_SLOTS.acquire(blocking=False):
            self.send_json(503, {"ok": False, "error": "SCANNER_BUSY"})
            return
        try:
            self.scan_request()
        finally:
            SCAN_SLOTS.release()

    def scan_request(self):
        key = self.headers.get("x-belybuz-attestation-key", "")
        if len(key.encode("utf-8")) < 32:
            self.send_json(503, {"ok": False, "error": "SCANNER_KEY_UNAVAILABLE"})
            return
        organization = self.headers.get("x-belybuz-organization-id", "")
        intent = self.headers.get("x-belybuz-intent-id", "")
        object_id = self.headers.get("x-belybuz-object-id", "")
        declared_mime = self.headers.get("x-belybuz-declared-mime", "")
        expected_sha = self.headers.get("x-belybuz-expected-sha256", "")
        try:
            max_bytes = int(self.headers.get("x-belybuz-max-bytes", "0"))
        except ValueError:
            max_bytes = 0
        if not all(ID_RE.fullmatch(v) for v in (organization, intent, object_id)):
            self.send_json(400, {"ok": False, "error": "INVALID_RESOURCE_ID"})
            return
        if declared_mime not in ALLOWED_MIME or not 1 <= max_bytes <= MAX_EVIDENCE_BYTES:
            self.send_json(400, {"ok": False, "error": "INVALID_SCAN_LIMIT_OR_MIME"})
            return
        if expected_sha and not SHA_RE.fullmatch(expected_sha):
            self.send_json(400, {"ok": False, "error": "INVALID_EXPECTED_DIGEST"})
            return

        try:
            transfer = single_header(self.headers, "transfer-encoding") or ""
            content_length = single_header(self.headers, "content-length")
            chunked = is_chunked_request(transfer, content_length)
        except ValueError as exc:
            self.send_json(400, {"ok": False, "error": str(exc)})
            return
        if not chunked and content_length is None:
            self.send_json(411, {"ok": False, "error": "CONTENT_LENGTH_REQUIRED"})
            return
        if content_length is not None:
            try:
                declared_length = parse_content_length(content_length)
            except ValueError:
                self.send_json(400, {"ok": False, "error": "INVALID_CONTENT_LENGTH"})
                return
            if declared_length > max_bytes:
                self.send_json(413, {"ok": False, "error": "EVIDENCE_TOO_LARGE"})
                return

        try:
            db_version, db_updated, _ = database_metadata()
            engine = engine_version()
        except Exception:
            self.send_json(503, {"ok": False, "error": "SCANNER_NOT_READY"})
            return

        digest = hashlib.sha256()
        prefix = bytearray()
        total = 0

        deadline = time.monotonic() + MAX_SCAN_SECONDS

        def scan_chunks():
            nonlocal total
            for chunk in self.iter_body(max_bytes, chunked, deadline):
                total += len(chunk)
                if total > max_bytes:
                    raise ValueError("EVIDENCE_TOO_LARGE")
                if len(prefix) < 1024:
                    prefix.extend(chunk[:1024 - len(prefix)])
                digest.update(chunk)
                yield chunk

        try:
            verdict = clamd_scan(scan_chunks(), deadline)
        except ValueError as exc:
            self.send_json(413, {"ok": False, "error": str(exc)})
            return
        except (OSError, TimeoutError, socket.timeout):
            self.send_json(503, {"ok": False, "error": "SCANNER_ENGINE_UNAVAILABLE"})
            return
        except Exception:
            self.send_json(503, {"ok": False, "error": "SCANNER_STREAM_FAILED"})
            return

        if total < 1:
            self.send_json(400, {"ok": False, "error": "EMPTY_EVIDENCE"})
            return
        actual_sha = digest.hexdigest()
        detected = detect_mime(bytes(prefix))
        if detected not in ALLOWED_MIME or detected != declared_mime:
            self.send_json(415, {"ok": False, "error": "EVIDENCE_MIME_MISMATCH"})
            return
        if expected_sha and not hmac.compare_digest(actual_sha, expected_sha):
            self.send_json(422, {"ok": False, "error": "EVIDENCE_CHECKSUM_MISMATCH"})
            return
        attestation = signed_attestation(
            {"organization": organization, "intent": intent, "object": object_id},
            total, verdict, actual_sha, detected, key, db_version, db_updated, engine
        )
        self.send_json(200, attestation)

    def iter_body(self, max_bytes, chunked, deadline):
        def read(size=None, line=False):
            self.connection.settimeout(remaining_seconds(deadline))
            return self.rfile.readline(size) if line else self.rfile.read(size)

        if chunked:
            while True:
                line = read(128, line=True)
                if not line or len(line) > 127:
                    raise ValueError("PARTIAL_CHUNKED_BODY")
                size = parse_chunk_size_line(line)
                if size == 0:
                    consume_chunk_trailers(lambda limit: read(limit, line=True))
                    return
                if size < 0 or size > max_bytes:
                    raise ValueError("EVIDENCE_TOO_LARGE")
                remaining = size
                while remaining:
                    data = read(min(64 * 1024, remaining))
                    if not data:
                        raise ValueError("PARTIAL_CHUNKED_BODY")
                    remaining -= len(data)
                    yield data
                if read(2) != b"\r\n":
                    raise ValueError("INVALID_CHUNK_TERMINATOR")
        else:
            remaining = int(self.headers.get("content-length", "0"))
            while remaining:
                data = read(min(64 * 1024, remaining))
                if not data:
                    raise ValueError("PARTIAL_REQUEST_BODY")
                remaining -= len(data)
                yield data


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    server = Server(("0.0.0.0", PORT), Handler)
    server.serve_forever(poll_interval=0.25)
