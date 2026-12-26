#!/usr/bin/env python3
"""Black-box EICAR and clean-file checks against a running scanner container."""
import hashlib
import hmac
import http.client
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server

HOST = os.environ.get("SCANNER_HOST", "127.0.0.1")
PORT = int(os.environ.get("SCANNER_PORT", "18080"))
KEY = os.environ["SCANNER_TEST_KEY"]


def post(payload, mime="application/pdf"):
    conn = http.client.HTTPConnection(HOST, PORT, timeout=30)
    headers = {
        "content-type": "application/octet-stream",
        "content-length": str(len(payload)),
        "x-belybuz-attestation-key": KEY,
        "x-belybuz-organization-id": "org-preview-a",
        "x-belybuz-intent-id": "intent-preview-a",
        "x-belybuz-object-id": "object-preview-a",
        "x-belybuz-declared-mime": mime,
        "x-belybuz-expected-sha256": hashlib.sha256(payload).hexdigest(),
        "x-belybuz-max-bytes": str(10 * 1024 * 1024),
    }
    conn.request("POST", "/v1/scan", body=payload, headers=headers)
    response = conn.getresponse()
    body = response.read()
    conn.close()
    return response.status, json.loads(body)


def verify(value):
    signature = value.pop("signature")
    import base64
    decoded = base64.urlsafe_b64decode(signature + "=")
    expected = hmac.new(KEY.encode(), server.canonical_payload(value), hashlib.sha256).digest()
    assert hmac.compare_digest(expected, decoded), "invalid HMAC signature"


# A harmless PDF header containing the industry-standard EICAR test string.
eicar = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
clean_pdf = b"%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"
malicious_pdf = (
    b"%PDF-1.7\n1 0 obj\n<< /Length " + str(len(eicar)).encode() +
    b" >>\nstream\n" + eicar + b"\nendstream\nendobj\n%%EOF\n"
)

malicious_jpeg = b"\xff\xd8\xff\xfe" + (len(eicar) + 2).to_bytes(2, "big") + eicar + b"\xff\xd9"

for attempt in range(60):
    try:
        conn = http.client.HTTPConnection(HOST, PORT, timeout=2)
        conn.request("GET", "/health")
        response = conn.getresponse()
        response.read()
        conn.close()
        if response.status == 200:
            break
    except OSError:
        pass
    time.sleep(2)
else:
    raise SystemExit("scanner container did not become healthy")

status, clean = post(clean_pdf)
assert status == 200 and clean["verdict"] == "CLEAN", (status, clean)
verify(clean)

status, malicious = post(malicious_jpeg, "image/jpeg")
assert status == 200 and malicious["verdict"] == "MALICIOUS", (status, malicious)
verify(malicious)

# Content sniffing must reject a PDF declared as JPEG, even if ClamAV reports clean.
conn = http.client.HTTPConnection(HOST, PORT, timeout=30)
headers = {
    "content-length": str(len(clean_pdf)),
    "x-belybuz-attestation-key": KEY,
    "x-belybuz-organization-id": "org-preview-a",
    "x-belybuz-intent-id": "intent-preview-a",
    "x-belybuz-object-id": "object-preview-a",
    "x-belybuz-declared-mime": "image/jpeg",
    "x-belybuz-expected-sha256": hashlib.sha256(clean_pdf).hexdigest(),
    "x-belybuz-max-bytes": str(10 * 1024 * 1024),
}
conn.request("POST", "/v1/scan", body=clean_pdf, headers=headers)
response = conn.getresponse()
response.read()
conn.close()
assert response.status == 415, response.status
print("PASS: live ClamAV clean PDF, EICAR detection, HMAC and MIME spoof rejection")
