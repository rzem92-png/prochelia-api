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
- HTTPS-only `Strict-Transport-Security: max-age=31536000; includeSubDomains`

These headers reduce browser-side exposure but do not replace authentication, authorization, CSRF defenses, output encoding, CSP on any separately served HTML frontend, TLS configuration, or correct CORS policy. HSTS with `includeSubDomains` requires every subdomain to support HTTPS; confirm that domain-wide prerequisite before release.

Validation must exercise every outer middleware return branch and preserve response status/body. A future route wrapper must remain inside the central finalizer, not bypass it.