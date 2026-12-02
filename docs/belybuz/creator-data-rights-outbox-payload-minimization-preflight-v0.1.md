# BELYBUZ outbox payload minimization preflight v0.1

Pure, non-mutating allowlist gate for a privacy-minimized outbox payload. Accepts only schema version 1 and fixed identifiers, event/action/resource references, timestamps, correlation identifier, and a SHA-256-shaped request fingerprint. Unknown fields (including free text or personal-data fields) are rejected. Tenant, event and consumer must match the scope.

This is a candidate only: payload authenticity, source authorization, fingerprint computation, durable storage, transport, delivery, and downstream authorization are NOT verified or performed. The function never returns payload content and always reports execution/dispatch false. Integration still requires source-side allowlist enforcement, cryptographic verification, tenant-scoped retrieval, atomic delivery controls, retention/privacy review, and E2E tests.


## Hostile JavaScript object boundary

The function is intended for ordinary JSON-decoded records, not arbitrary in-process object references. Accessor properties are rejected without invoking their getters. JavaScript Proxy reflection can invoke `getPrototypeOf`, `ownKeys`, and `getOwnPropertyDescriptor` traps; thrown traps fail closed, but any side effects performed by a trap cannot be undone. Callers must pass freshly parsed JSON data and must not pass attacker-controlled Proxy objects. This preflight does not establish source authenticity or authorization.
