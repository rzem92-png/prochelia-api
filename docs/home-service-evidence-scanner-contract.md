# BELYBUZ — Home Services private evidence scanner contract

Status: implementation contract and fail-closed adapter only. No scanner service is provisioned or bound in Preview/Production.

## Trust boundary

The API Worker is the only component allowed to read private quarantine objects from the `HOME_SERVICE_EVIDENCE` R2 bucket. Browsers and clients never receive an R2 URL or scanner service URL. The API invokes a private Worker service binding named `HOME_SERVICE_EVIDENCE_SCANNER`; it does not call a public scanner endpoint.

The scanner must:
- consume the complete request stream, enforce the supplied byte ceiling, and compute SHA-256 over every byte;
- detect MIME from file content, not the client-supplied Content-Type;
- run an antivirus engine and a current signature database;
- return a signed attestation only after the scan has completed;
- never return CLEAN on timeout, partial read, engine error, stale signature database, unsupported format, or uncertain verdict;
- avoid logging file bytes, filenames, addresses, access instructions, tokens, or other evidence content.

Allowed MIME values in the current adapter are `image/jpeg`, `image/png`, and `application/pdf`. The current maximum evidence object is 10 MiB. Expand only with explicit threat-model review and tests.

## Service request

The API sends a streaming `POST https://evidence-scanner.internal/v1/scan` over the internal service binding:
- body: the quarantined object bytes;
- `x-belybuz-organization-id`;
- `x-belybuz-intent-id`;
- `x-belybuz-object-id`;
- `x-belybuz-declared-mime`;
- `x-belybuz-expected-sha256` (empty only when no upload-time digest was supplied);
- `x-belybuz-max-bytes`.

The API checks the R2 key prefix `quarantine/{organizationId}/{intentId}/`, the R2 object size, and the maximum before sending the stream.

Upload capabilities must be single-use and scoped to one server-generated random key. The quarantine write must be create-only (no overwrite); clients never choose the key and never receive bucket credentials or a public object URL. Record the R2 ETag when the object is quarantined. The integration must re-check the object's ETag and size after scanning and before the D1 promotion transaction; any mismatch rejects the scan. No code path may replace bytes at a quarantined key.

## Signed response

The scanner returns JSON with:
- `protocol_version: 1`;
- `organization_id`, `intent_id`, `object_id`;
- `size_bytes`;
- `verdict`: `CLEAN`, `MALICIOUS`, or `ERROR`;
- `sha256`, `detected_mime`;
- `scanner_name`, `scanner_version`, `engine_version`, `signature_database_version`;
- `signature_database_updated_at` (UTC timestamp, at most 24 hours old);
- `scanned_at` (UTC ISO timestamp);
- `signature` (base64url HMAC-SHA-256).

The HMAC covers UTF-8 bytes of the JSON serialization of this exact ordered array:

```json
[
  protocol_version,
  organization_id,
  intent_id,
  object_id,
  size_bytes,
  verdict,
  sha256,
  detected_mime,
  scanner_name,
  scanner_version,
  engine_version,
  signature_database_version,
  signature_database_updated_at,
  scanned_at
]
```

The shared key is a Worker secret named `HOME_SERVICE_SCANNER_ATTESTATION_KEY`, at least 32 bytes. It is not stored in D1, source control, R2 metadata, logs, or API responses. The API verifies HMAC in constant-time via Web Crypto, exact resource identity, size, expected digest (when supplied), allowed MIME, scan timestamp freshness (10 minutes maximum age; 60 seconds future skew), signature database freshness (24 hours maximum age), and bounded response size (16 KiB).

The D1 evidence object stores only the SHA-256 digest of the HMAC signature in `scanner_attestation_sha256`, plus scanner/engine/signature-database versions and the signature-database update timestamp. The raw signature and shared key are not persisted.


## Optional hosted Threatless adapter (Preview evaluation only)

The API Worker also contains an optional adapter for the hosted Threatless ClamAV API:
- `POST https://api.trythreatless.com/api/v1/scans`, multipart field `file`, header `X-API-KEY`.
- The published Free quota is five scans per hour and the documented maximum upload is 10 MB. The adapter fails closed on HTTP 429; it does not retry around quota limits.
- It independently checks the R2 object's byte count, SHA-256 and JPEG/PNG/PDF magic bytes before forwarding, then checks the response content type, bounded JSON body, `infected` boolean and returned byte count.
- Three independent opt-in gates are required: `THREATLESS_ENABLED=true`, `THREATLESS_DATA_PROCESSING_APPROVED=true`, and `THREATLESS_ACCEPT_PROVIDER_FRESHNESS=true`. They are intentionally absent from deployment configuration by default.
- The provider documents daily ClamAV signature updates but does not expose an exact signature database version or update timestamp in the scan response. The adapter records `PROVIDER_MANAGED_DAILY_REFRESH_UNVERIFIED`; this is explicitly weaker than the native scanner contract and must not be mistaken for an independently verified signature timestamp.
- The API Worker signs the normalized provider response with its own HMAC key. This proves that the BELYBUZ gateway created the attestation after receiving the provider response; it is **not** a provider-signed attestation and does not independently prove the provider's engine/version or signature database state.
- Provider documentation says file bytes are scanned in memory and discarded while scan metadata is retained. Before personal or confidential documents are sent, complete a documented Article 28 processor review, confirm the applicable DPA, subprocessors, actual processing/transfer locations, retention and deletion terms, and obtain the controller's approval. A public DPA or a claim of in-memory scanning alone is not sufficient evidence of EEA-only processing.
- Do not use the hosted adapter for real customer evidence until those legal/security checks are complete. A local synthetic test only tests adapter logic; it does not test the provider or establish compliance.

The dedicated private scanner binding remains the preferred architecture. The hosted adapter is an optional gated Preview candidate, not an automatic replacement and not a production approval.

## State transitions

1. Intent `CREATED` → `UPLOADED` only after a quarantined R2 object exists.
2. Object `QUARANTINED` → `SCANNING`; intent `UPLOADED` → `SCANNING`.
3. Scanner execution is protected by a single-owner lease. Only a SHA-256/base64url hash of a random lease token is stored; the raw token stays in Worker memory. The lease expires within ten minutes and increments a bounded attempt counter. A competing caller cannot acquire a live lease.
4. A timeout, worker crash or unavailable scanner releases the lease but leaves the object and intent in `SCANNING`; a later retry can acquire a new lease. Ten attempts is the hard automatic retry ceiling; exhausted records require human review.
5. API verifies the signed response.
6. Only a signed CLEAN attestation with matching tenant/intent/object/size/hash/MIME may set object `VERIFIED` and intent `VERIFIED`.
7. Signed MALICIOUS or ERROR verdicts produce a rejected object/intent and an audit event. Invalid signature, timeout, scanner absence, HTTP error, truncated response, or malformed response are fail-closed and must never produce VERIFIED.
8. A verified provider-check intent is consumed exactly once when its append-only provider-check record is inserted.
9. Only after these steps may downstream business workflows reference the evidence object.

The SQL migration requires scanner provenance for VERIFIED objects and makes checksum, scan verdict, scanner identity, engine/signature versions, timestamp and attestation digest immutable after verification/rejection.

## Consent integrity at intent creation

Migration `0030_home_services_consent_insert_guard.sql` closes the initial-insert gap: when consent fields are supplied with an intent, D1 verifies that the consent actor is the active CLIENT membership who owns the linked request. A separate append-only `CONSENT_RECORDED` audit event is written for consent captured at creation. The existing update-time owner check remains in force. A manager/provider cannot manufacture client consent by inserting an intent on the client's behalf.

## API orchestration helper

The API-side `scanAndPromoteHomeServiceEvidence` helper is a server-only orchestration primitive, not an upload endpoint:
- It loads the intent and its single private object using both organization and intent identifiers.
- It claims the bounded hashed lease before calling the internal scanner binding. A live lease cannot be replaced; an expired/released lease may be reacquired up to the ten-attempt ceiling.
- It requires the R2 `head` metadata to match the recorded ETag and byte size before scanning, then repeats the check after the scanner returns. Any change leaves the evidence unverified.
- A signed CLEAN response and unchanged R2 object are promoted in one D1 batch: object first, intent second. Signed MALICIOUS/ERROR responses become REJECTED. Scanner outage, timeout, malformed response or storage uncertainty release the lease and leave the records SCANNING for a later bounded retry.
- A lost lease or failed conditional update cannot be reported as successful promotion; the helper rereads D1 and confirms the final object and intent states.
- Callers must authenticate the actor, resolve active tenant membership, authorize the evidence subject and consent, and rate-limit before invoking it. The raw lease token and R2 object key must never be returned to the browser.

No upload-intent creation or upload route is exposed by this helper. The Worker routes remain fail-closed until the separate authenticated intent/upload flow and hosted scanner are validated.

## Operational gates — not yet satisfied

- Provision a dedicated scanner Worker/service with an independently reviewed antivirus engine and update policy.
- Bind it privately to the API Worker; no public endpoint.
- Configure `HOME_SERVICE_SCANNER_ATTESTATION_KEY` as a secret in both services through an approved secret-management process.
- Implement malware test corpus, EICAR positive case, MIME spoofing, archive/decompression bomb limits, timeout, partial stream, truncated response, stale signatures, tenant/object replay, invalid HMAC, scanner outage and key-rotation tests.
- Validate a real Preview end-to-end flow using an isolated D1 and private R2 object, then verify quarantine, scan attestation, D1 state transition, access authorization and deletion/purge.
- Define retention, legal hold, deletion and immutable audit requirements before production use.

Until every gate passes, `HOME_SERVICE_EVIDENCE_SCANNER` and `HOME_SERVICE_SCANNER_ATTESTATION_KEY` remain unconfigured, all evidence upload/verification routes remain fail-closed, and no evidence is declared CLEAN by synthetic tests.
