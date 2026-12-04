# BELYBUZ API response security headers

Every response emitted by the outer API middleware must pass through `applyApiSecurityHeaders`, including early rejections, rate-limit responses, body-limit failures, diagnostics, route responses, and sanitized internal errors.

Required headers:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- restrictive `Permissions-Policy`
- `Cache-Control: no-store` for API responses
- `X-Permitted-Cross-Domain-Policies: none`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS responses only

Why centralize: route handlers and early middleware exits can return before the legacy response wrapper. Applying headers only around the legacy router leaves security and cache-control gaps on V7, finance, recruitment, diagnostics, and rejection responses.

Content Security Policy is a document policy. Do not claim that setting CSP on JSON responses protects a separate frontend. If/when HTML is served by this Worker, inventory inline scripts, styles, assets, and origins first, then deploy a restrictive CSP in report-only mode and enforce it after compatibility tests.

These headers are defense in depth. They do not replace authentication, authorization, CSRF, tenant isolation, output encoding, or platform-level controls.
## CORS deployment boundary

`CORS_ORIGIN` is currently used as an exact allowlist for validating mutating request `Origin` headers; it does not, by itself, emit `Access-Control-Allow-Origin` or enable cross-origin browser access. The API therefore remains same-origin by default. If a separate frontend origin is required, implement a narrowly scoped preflight/response policy with exact origin, method, and header allowlists, credential rules, and tests before enabling it. Never use `*` with credentials, reflect arbitrary Origin values, or assume CSRF origin validation alone constitutes a complete CORS configuration.