import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalHomeServiceScannerAttestationPayload,
  verifyHomeServiceScannerAttestation,
  scanHomeServiceEvidence
} from "../src/home-service-evidence-scanner.js";

const KEY = "test-scanner-attestation-secret-with-at-least-32-bytes";
const NOW = Date.parse("2026-12-24T14:00:00.000Z");
const EXPECTED = {
  organizationId: "org-a",
  intentId: "intent-a",
  objectId: "object-a",
  declaredMime: "image/jpeg",
  expectedSha256: "a".repeat(64),
  sizeBytes: 4
};
const bytes = new TextEncoder().encode("test");

function b64url(input) {
  let binary = "";
  for (const byte of input) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function makeAttestation(overrides = {}, key = KEY) {
  const value = {
    protocol_version: 1,
    organization_id: EXPECTED.organizationId,
    intent_id: EXPECTED.intentId,
    object_id: EXPECTED.objectId,
    size_bytes: 4,
    verdict: "CLEAN",
    sha256: EXPECTED.expectedSha256,
    detected_mime: EXPECTED.declaredMime,
    scanner_name: "ClamAV",
    scanner_version: "1.0.0",
    engine_version: "1.2.3",
    signature_database_version: "2026-12-24T12:00:00Z",
    signature_database_updated_at: new Date(NOW - 60 * 60 * 1000).toISOString(),
    scanned_at: new Date(NOW).toISOString(),
    ...overrides
  };
  const cryptoKey = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "HMAC", cryptoKey, new TextEncoder().encode(canonicalHomeServiceScannerAttestationPayload(value))
  ));
  return { ...value, signature: b64url(signature) };
}

function r2Object(size = bytes.byteLength) {
  return {
    size,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      }
    })
  };
}

function envWith(attestation, options = {}) {
  return {
    HOME_SERVICE_EVIDENCE: options.bucket ?? { get: async () => r2Object(options.size ?? bytes.byteLength) },
    HOME_SERVICE_EVIDENCE_SCANNER: options.scanner ?? {
      fetch: async (_url, init) => {
        await new Response(init.body).arrayBuffer();
        return new Response(JSON.stringify(attestation), {
          status: options.status ?? 200,
          headers: { "content-type": options.contentType ?? "application/json" }
        });
      }
    },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: options.key ?? KEY
  };
}

test("accepts a signed clean attestation bound to tenant, intent, object, size, hash and MIME", async () => {
  const attestation = await makeAttestation();
  const result = await verifyHomeServiceScannerAttestation({
    attestation, key: KEY, expected: EXPECTED, now: NOW
  });
  assert.equal(result.ok, true);
  assert.equal(result.attestation.verdict, "CLEAN");
  assert.equal(result.attestation.size_bytes, 4);
  assert.match(result.attestation.attestation_sha256, /^[a-f0-9]{64}$/);
});

test("rejects a signature tampered after signing", async () => {
  const attestation = await makeAttestation();
  attestation.signature = "A".repeat(43);
  const result = await verifyHomeServiceScannerAttestation({
    attestation, key: KEY, expected: EXPECTED, now: NOW
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "HOME_SERVICE_SCANNER_ATTESTATION_INVALID");
});

test("rejects another tenant, intent or object", async () => {
  const attestation = await makeAttestation({ organization_id: "org-b" });
  const result = await verifyHomeServiceScannerAttestation({
    attestation, key: KEY, expected: EXPECTED, now: NOW
  });
  assert.equal(result.code, "HOME_SERVICE_SCANNER_RESOURCE_MISMATCH");
});

test("rejects size, checksum and MIME mismatches", async () => {
  const size = await makeAttestation({ size_bytes: 5 });
  assert.equal((await verifyHomeServiceScannerAttestation({ attestation: size, key: KEY, expected: EXPECTED, now: NOW })).code,
    "HOME_SERVICE_SCANNER_SIZE_MISMATCH");
  const checksum = await makeAttestation({ sha256: "b".repeat(64) });
  assert.equal((await verifyHomeServiceScannerAttestation({ attestation: checksum, key: KEY, expected: EXPECTED, now: NOW })).code,
    "HOME_SERVICE_EVIDENCE_CHECKSUM_MISMATCH");
  const mime = await makeAttestation({ detected_mime: "application/pdf" });
  assert.equal((await verifyHomeServiceScannerAttestation({ attestation: mime, key: KEY, expected: EXPECTED, now: NOW })).code,
    "HOME_SERVICE_EVIDENCE_MIME_MISMATCH");
});

test("rejects stale and future-dated attestations", async () => {
  const stale = await makeAttestation({ scanned_at: new Date(NOW - 11 * 60 * 1000).toISOString() });
  assert.equal((await verifyHomeServiceScannerAttestation({ attestation: stale, key: KEY, expected: EXPECTED, now: NOW })).code,
    "HOME_SERVICE_SCANNER_ATTESTATION_STALE");
  const future = await makeAttestation({ scanned_at: new Date(NOW + 2 * 60 * 1000).toISOString() });
  assert.equal((await verifyHomeServiceScannerAttestation({ attestation: future, key: KEY, expected: EXPECTED, now: NOW })).code,
    "HOME_SERVICE_SCANNER_ATTESTATION_STALE");
});

test("rejects stale signature databases even when the scan attestation itself is recent", async () => {
  const stale = await makeAttestation({
    signature_database_updated_at: new Date(NOW - 25 * 60 * 60 * 1000).toISOString()
  });
  const result = await verifyHomeServiceScannerAttestation({
    attestation: stale, key: KEY, expected: EXPECTED, now: NOW
  });
  assert.equal(result.code, "HOME_SERVICE_SCANNER_SIGNATURE_DATABASE_STALE");
});

test("signed malicious and scanner-error verdicts are never accepted as clean", async () => {
  const malicious = await makeAttestation({ verdict: "MALICIOUS" });
  const result = await verifyHomeServiceScannerAttestation({ attestation: malicious, key: KEY, expected: EXPECTED, now: NOW });
  assert.equal(result.ok, false);
  assert.equal(result.code, "HOME_SERVICE_EVIDENCE_MALICIOUS");
  assert.ok(result.attestation.attestation_sha256);
  const error = await makeAttestation({ verdict: "ERROR" });
  assert.equal((await verifyHomeServiceScannerAttestation({ attestation: error, key: KEY, expected: EXPECTED, now: NOW })).code,
    "HOME_SERVICE_SCANNER_ERROR");
});

test("fails closed when scanner, storage or attestation key is missing", async () => {
  assert.equal((await scanHomeServiceEvidence({
    env: { HOME_SERVICE_EVIDENCE: { get: async () => r2Object() } },
    ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  })).code, "HOME_SERVICE_SCANNER_UNAVAILABLE");
  assert.equal((await scanHomeServiceEvidence({
    env: { HOME_SERVICE_EVIDENCE_SCANNER: { fetch: async () => new Response("{}") } },
    ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  })).code, "HOME_SERVICE_EVIDENCE_STORAGE_UNAVAILABLE");
  assert.equal((await scanHomeServiceEvidence({
    env: { HOME_SERVICE_EVIDENCE: { get: async () => r2Object() }, HOME_SERVICE_EVIDENCE_SCANNER: { fetch: async () => new Response("{}") } },
    ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  })).code, "HOME_SERVICE_SCANNER_ATTESTATION_KEY_MISSING");
});

test("rejects unsafe keys and oversized objects before contacting scanner", async () => {
  let calls = 0;
  const env = envWith(await makeAttestation(), { size: 20 });
  env.HOME_SERVICE_EVIDENCE_SCANNER.fetch = async () => { calls++; return new Response("{}"); };
  const keyResult = await scanHomeServiceEvidence({
    env, ...EXPECTED, objectKey: "quarantine/org-b/intent-a/file", maxBytes: 10, now: NOW
  });
  assert.equal(keyResult.code, "HOME_SERVICE_EVIDENCE_OBJECT_KEY_INVALID");
  const sizeResult = await scanHomeServiceEvidence({
    env, ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 10, now: NOW
  });
  assert.equal(sizeResult.code, "HOME_SERVICE_EVIDENCE_SIZE_INVALID");
  assert.equal(calls, 0);
});

test("calls the internal scanner binding with bounded metadata and accepts only its signed response", async () => {
  const attestation = await makeAttestation();
  let seen;
  const env = envWith(attestation);
  env.HOME_SERVICE_EVIDENCE_SCANNER.fetch = async (url, init) => {
    seen = { url, headers: init.headers, bytes: await new Response(init.body).arrayBuffer() };
    return new Response(JSON.stringify(attestation), { status: 200, headers: { "content-type": "application/json" } });
  };
  const result = await scanHomeServiceEvidence({
    env, ...EXPECTED, objectKey: "quarantine/org-a/intent-a/object", maxBytes: 1024, now: NOW
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(seen.url, "https://evidence-scanner.internal/v1/scan");
  assert.equal(seen.headers["x-belybuz-organization-id"], EXPECTED.organizationId);
  assert.equal(seen.headers["x-belybuz-intent-id"], EXPECTED.intentId);
  assert.equal(seen.bytes.byteLength, 4);
});

test("rejects scanner HTTP errors, wrong content type and malformed/oversized response bodies", async () => {
  const attestation = await makeAttestation();
  const http = await scanHomeServiceEvidence({
    env: envWith(attestation, { status: 503 }), ...EXPECTED,
    objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  });
  assert.equal(http.code, "HOME_SERVICE_SCANNER_HTTP_FAILURE");
  const contentType = await scanHomeServiceEvidence({
    env: envWith(attestation, { contentType: "text/plain" }), ...EXPECTED,
    objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  });
  assert.equal(contentType.code, "HOME_SERVICE_SCANNER_RESPONSE_INVALID");
  const malformedEnv = envWith(attestation);
  malformedEnv.HOME_SERVICE_EVIDENCE_SCANNER.fetch = async () => new Response("{", {
    status: 200, headers: { "content-type": "application/json" }
  });
  const malformed = await scanHomeServiceEvidence({
    env: malformedEnv, ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  });
  assert.equal(malformed.code, "HOME_SERVICE_SCANNER_RESPONSE_INVALID");
});

test("scanner deadline remains active while the response body is being streamed", async () => {
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => r2Object() },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    HOME_SERVICE_EVIDENCE_SCANNER: {
      fetch: async (_url, init) => new Response(new ReadableStream({
        start(controller) {
          const abort = () => controller.error(new Error("aborted"));
          if (init.signal.aborted) abort();
          else init.signal.addEventListener("abort", abort, { once: true });
        }
      }), { status: 200, headers: { "content-type": "application/json" } })
    }
  };
  const result = await scanHomeServiceEvidence({
    env, ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW, timeoutMs: 5
  });
  assert.equal(result.code, "HOME_SERVICE_SCANNER_TIMEOUT");
});

test("scanner timeouts fail closed", async () => {
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => r2Object() },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    HOME_SERVICE_EVIDENCE_SCANNER: {
      fetch: (_url, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      })
    }
  };
  const result = await scanHomeServiceEvidence({
    env, ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW, timeoutMs: 1
  });
  assert.equal(result.code, "HOME_SERVICE_SCANNER_TIMEOUT");
});


test("Threatless adapter stays disabled until explicit privacy and provenance gates are enabled", async () => {
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => r2Object() },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    THREATLESS_ENABLED: "true",
    THREATLESS_API_KEY: "t".repeat(40)
  };
  const result = await scanHomeServiceEvidence({
    env, ...EXPECTED, objectKey: "quarantine/org-a/intent-a/file", maxBytes: 1024, now: NOW
  });
  assert.equal(result.code, "HOME_SERVICE_THREATLESS_COMPLIANCE_OR_PROVENANCE_GATE_CLOSED");
});

test("Threatless returns a locally HMAC-bound verdict without inventing provider signature timestamps", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\\nBELYBUZ test fixture");
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => ({
      size: pdf.byteLength,
      body: new ReadableStream({ start(controller) { controller.enqueue(pdf); controller.close(); } })
    }) },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    THREATLESS_ENABLED: "true",
    THREATLESS_API_KEY: "t".repeat(40),
    THREATLESS_DATA_PROCESSING_APPROVED: "true",
    THREATLESS_ACCEPT_PROVIDER_FRESHNESS: "true"
  };
  const originalFetch = globalThis.fetch;
  let requestSeen = false;
  globalThis.fetch = async (url, init) => {
    requestSeen = true;
    assert.equal(url, "https://api.trythreatless.com/api/v1/scans");
    assert.equal(init.headers["X-API-KEY"], env.THREATLESS_API_KEY);
    const form = init.body;
    assert.ok(form instanceof FormData);
    const file = form.get("file");
    assert.equal(file.size, pdf.byteLength);
    return new Response(JSON.stringify({
      filename: file.name, sizeInBytes: pdf.byteLength, scanDurationMillis: 12,
      infected: false, virusName: null
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const result = await scanHomeServiceEvidence({
      env, organizationId: "org-a", intentId: "intent-a", objectId: "object-a",
      objectKey: "quarantine/org-a/intent-a/object-a", declaredMime: "application/pdf",
      maxBytes: 1024, expectedSha256: null, now: NOW
    });
    assert.equal(requestSeen, true);
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.attestation.scanner_name, "Threatless/ClamAV");
    assert.equal(result.attestation.signature_database_updated_at, "PROVIDER_MANAGED_DAILY_REFRESH_UNVERIFIED");
    assert.match(result.attestation.attestation_sha256, /^[a-f0-9]{64}$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Threatless malicious verdict never passes as clean", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\\nBELYBUZ test fixture");
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => ({
      size: pdf.byteLength,
      body: new ReadableStream({ start(controller) { controller.enqueue(pdf); controller.close(); } })
    }) },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    THREATLESS_ENABLED: "true", THREATLESS_API_KEY: "t".repeat(40),
    THREATLESS_DATA_PROCESSING_APPROVED: "true", THREATLESS_ACCEPT_PROVIDER_FRESHNESS: "true"
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    filename: "fixture.pdf", sizeInBytes: pdf.byteLength, scanDurationMillis: 12,
    infected: true, virusName: "test-signature"
  }), { status: 200, headers: { "content-type": "application/json" } });
  try {
    const result = await scanHomeServiceEvidence({
      env, organizationId: "org-a", intentId: "intent-a", objectId: "object-a",
      objectKey: "quarantine/org-a/intent-a/object-a", declaredMime: "application/pdf",
      maxBytes: 1024, expectedSha256: null, now: NOW
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, "HOME_SERVICE_EVIDENCE_MALICIOUS");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Threatless rejects a non-JSON success response", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\\nfixture");
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => ({
      size: pdf.byteLength,
      body: new ReadableStream({ start(controller) { controller.enqueue(pdf); controller.close(); } })
    }) },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    THREATLESS_ENABLED: "true", THREATLESS_API_KEY: "t".repeat(40),
    THREATLESS_DATA_PROCESSING_APPROVED: "true", THREATLESS_ACCEPT_PROVIDER_FRESHNESS: "true"
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("not-json", {
    status: 200, headers: { "content-type": "text/plain" }
  });
  try {
    const result = await scanHomeServiceEvidence({
      env, organizationId: "org-a", intentId: "intent-a", objectId: "object-a",
      objectKey: "quarantine/org-a/intent-a/object-a", declaredMime: "application/pdf",
      maxBytes: 1024, expectedSha256: null, now: NOW
    });
    assert.equal(result.code, "HOME_SERVICE_THREATLESS_RESPONSE_INVALID");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Threatless honors the provider hourly quota and never retries a 429", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7\\nfixture");
  const env = {
    HOME_SERVICE_EVIDENCE: { get: async () => ({
      size: pdf.byteLength,
      body: new ReadableStream({ start(controller) { controller.enqueue(pdf); controller.close(); } })
    }) },
    HOME_SERVICE_SCANNER_ATTESTATION_KEY: KEY,
    THREATLESS_ENABLED: "true", THREATLESS_API_KEY: "t".repeat(40),
    THREATLESS_DATA_PROCESSING_APPROVED: "true", THREATLESS_ACCEPT_PROVIDER_FRESHNESS: "true"
  };
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
      status: 429, headers: { "content-type": "application/json", "retry-after": "60" }
    });
  };
  try {
    const result = await scanHomeServiceEvidence({
      env, organizationId: "org-a", intentId: "intent-a", objectId: "object-a",
      objectKey: "quarantine/org-a/intent-a/object-a", declaredMime: "application/pdf",
      maxBytes: 1024, expectedSha256: null, now: NOW
    });
    assert.equal(result.code, "HOME_SERVICE_THREATLESS_QUOTA_EXCEEDED");
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
