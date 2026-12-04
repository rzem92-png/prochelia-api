# Mission security-code webhook authentication protocol

Status: implementation contract for the outbound Prochélia notification webhook. This document does not assert that any external receiver has been migrated or verified.

## Required transport and secret

- HTTPS only. The sender rejects non-HTTPS URLs, URL credentials, fragments, and HTTP redirects.
- Configure `SECURITY_CODE_WEBHOOK_SECRET` as a randomly generated secret with at least 32 characters (prefer 32 random bytes encoded as base64url or hex).
- Keep the secret in the Worker secret store. Never commit it, put it in D1, log it, or send it to Nexus Supra or any model prompt.
- Rotate by coordinating the sender and receiver. Do not silently fall back to the legacy digest scheme.

## Version 1 signature

The sender serializes the JSON payload once and signs the exact UTF-8 bytes that it sends. It sends these headers:

- `x-prochelia-timestamp`: Unix time in seconds.
- `x-prochelia-event-id`: UUID unique to this delivery attempt.
- `idempotency-key`: the same event UUID.
- `x-prochelia-signature`: `v1=<lowercase hexadecimal HMAC-SHA-256>`.

The HMAC key is the configured shared secret. The signed UTF-8 message is exactly:

```text
<timestamp>.<event-id>.<raw-request-body>
```

The receiver must:

1. Require HTTPS and reject missing, malformed, or unsupported signature versions.
2. Reject timestamps outside a narrow clock-skew window (recommended: 300 seconds).
3. Recompute HMAC-SHA-256 over the exact raw body bytes and the exact timestamp/event-id prefix.
4. Compare the expected and supplied MACs in constant time; do not compare ordinary strings early-exit.
5. Persist event IDs with a uniqueness constraint and make processing idempotent. Reject or safely acknowledge duplicates without repeating side effects.
6. Verify the event type and payload schema before using any mission code. Never treat a valid signature as proof that the mission or recipient is authorized.
7. Avoid logging request bodies, mission codes, signatures, or the shared secret.

## Rollout gate

The receiver must be updated and tested against the v1 contract before the sender is enabled in any environment that carries real mission codes. The sender deliberately fails closed for invalid configuration and does not fall back to the legacy `SHA-256(secret + "." + body)` construction. The old receiver protocol is therefore not assumed compatible.

This HMAC protects message authenticity and integrity; it is not encryption and does not make the payload quantum-resistant. HTTPS protects transport. Mission codes remain short-lived, single-use credentials and require the separate server-side mission, identity, device, and presence checks.

## Exact egress destination allowlist (P0)

- Configure `SECURITY_CODE_WEBHOOK_HOSTS` as a comma-separated list of exact DNS hostnames approved for the notification receiver (for example, `notify.example.com`). Do not include schemes, ports, paths, wildcards, suffix patterns, or user-controlled values.
- The sender requires the URL hostname to match one allowlist entry exactly after lowercase normalization and removal of one trailing DNS dot. It rejects IP literals, single-label hosts, `localhost`, `.localhost`, `.local`, and `.internal` names, in addition to the HTTPS/credentials/fragment checks above.
- Redirects remain disabled (`redirect: error`) so a trusted endpoint cannot redirect the request to an unapproved destination.
- The release configuration check must require the URL, 32+ character secret, and host allowlist together. Missing allowlist means delivery is unavailable; there is no permissive fallback.
- This application-layer allowlist is not a substitute for provider/network egress policy. The receiver host must be controlled, DNS/TLS monitored, and outbound network destinations restricted at the platform boundary where supported. Do not claim that hostname allowlisting alone defeats DNS compromise or rebinding.