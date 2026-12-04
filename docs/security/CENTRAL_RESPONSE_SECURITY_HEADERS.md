# BELYBUZ — central HTTP response security headers

Status: candidate application-layer control, subject to exact-head CI and deployment-specific review.

Every response emitted by the outer Worker middleware must pass through one finalizer, including successful routes, authentication failures, authorization failures, validation rejections, rate-limit responses, preflight diagnostics, and sanitized internal errors.

Baseline headers:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- restrictive `Permissions-Policy`
- `Cross-Origin-Resource-Policy: same-origin`
- `X-Permitted-Cross-Domain-Policies: none`
- `Cache-Control: no-store`
- HTTPS-only `Strict-Transport-Security: max-age=31536000`

These headers reduce browser-side exposure but do not replace authentication, authorization, CSRF defenses, output encoding, CSP on any separately served HTML frontend, TLS configuration, or correct CORS policy. `includeSubDomains` and preload are deliberately not enabled by default; they require an inventory proving every affected subdomain supports HTTPS and an explicit domain-owner decision.

Validation must exercise every outer middleware return branch and preserve response status/body. A future route wrapper must remain inside the central finalizer, not bypass it.