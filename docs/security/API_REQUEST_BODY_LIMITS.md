# BELYBUZ API request-body resource limits

Status: application-layer guard for mutating API requests. This does not replace Cloudflare platform limits, rate limiting, per-route schema limits, or upload-specific controls.

## Current guard

- Mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`) are bounded to 1 MiB (1,048,576 bytes) before persistent rate limiting or route handlers.
- A valid `Content-Length` larger than the cap is rejected with HTTP 413.
- Invalid/non-decimal `Content-Length` is rejected with HTTP 400.
- Requests without `Content-Length` are still streamed and counted; the reader is cancelled as soon as the cap is crossed.
- The bounded body is reconstructed for the existing JSON handlers. Non-mutating requests are not buffered by this helper.
- Payment webhooks retain their separate, stricter 256 KiB streaming limit and signature verification sequence.

## Acceptance and rollout

- Every new route must declare and test its maximum accepted payload size and schema complexity.
- File uploads must use a dedicated, authenticated object-storage upload flow with content-type inspection, malware scanning, size quotas, and tenant-scoped object keys; do not raise the global JSON cap to accommodate file bytes.
- Keep rate limits, concurrency limits, request timeouts, D1 query bounds, pagination bounds, and per-tenant quotas as separate controls.
- Test exact boundary, one byte over, missing/invalid `Content-Length`, chunked bodies, cancellation, and body reconstruction on the exact candidate SHA.

A 1 MiB cap is a global safety ceiling, not a claim that every route is safe from algorithmic complexity or all denial-of-service vectors.