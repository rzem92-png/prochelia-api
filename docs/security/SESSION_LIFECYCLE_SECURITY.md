# BELYBUZ — Session lifecycle security and implementation gates

Status: security specification and audit evidence only. This document does not claim that idle expiry, session rotation, device binding, or global revocation are implemented.

## 1. Audited baseline

At the audited branch snapshot (parent commit `5bdfc7ed2570ec2ff7d69189f4a4c1bfae20ccde`):

- Session bearer tokens are generated from 32 random bytes.
- The database stores a SHA-256 digest of the token, not the bearer token.
- The cookie is HttpOnly, Secure, SameSite=Lax, Path=/, with a seven-day Max-Age.
- The database session row has `id`, `user_id`, `token_hash`, `expires_at`, and `created_at`.
- Authentication checks the absolute expiry and active user status.
- Logout deletes the current token digest.
- Expired sessions are cleaned for a user at successful login.
- Duplicate session cookies are rejected by the parser in the preceding security change.

Observed gaps to close before production: no idle timeout or last-activity tracking; no explicit revocation timestamp/reason; no session-family rotation/reuse detection; no audited all-device revocation workflow; and no demonstrated periodic global expired-session cleanup. The canonical Preview bootstrap shown in the audit also does not declare a foreign key or explicit index for `sessions.user_id`. Verify every deployed schema lineage before changing it.

## 2. Required session lifecycle

Implement only through a reviewed additive migration and compatible code rollout:

1. Preserve the existing seven-day absolute expiry as a hard upper bound; add a separately configurable idle expiry with a conservative initial policy (for example 30 minutes for privileged roles and 12 hours for ordinary users, subject to product/legal review).
2. Record `last_seen_at` and update it with throttling (not on every request) to avoid a write amplification/DoS vector. Use an atomic conditional update so concurrent requests cannot extend an already expired or revoked session.
3. Add `revoked_at` and a bounded `revocation_reason_code`; never store secrets, raw tokens, or unnecessary personal data in audit metadata.
4. Rotate the session after authentication and privilege elevation. If refresh-token semantics are introduced, store only keyed/hash digests, rotate atomically, detect reuse, and revoke the entire token family on reuse.
5. Provide an authenticated “revoke all sessions” action for account recovery and security response. Require recent re-authentication and stronger step-up authentication for privileged roles.
6. Revoke sessions when an account is disabled, credentials are reset, MFA is reset, or a material role/permission change occurs.
7. Keep cookie flags HttpOnly, Secure, SameSite=Lax (or stricter where compatible), host-only, and Path=/; do not expose bearer tokens to JavaScript or URLs.
8. Enforce CSRF protections on cookie-authenticated state changes, including Origin and Fetch Metadata checks; test legitimate same-origin and non-browser API clients separately.
9. Add a scheduled, bounded cleanup process for expired/revoked rows. Cleanup must be idempotent, rate-limited, observable, and safe under retries.

## 3. Migration and compatibility gates

- Inventory all active migration directories, canonical Preview snapshots, test fixtures, and deployment manifests before choosing a migration number.
- Keep production and Preview migration sequences coherent; never execute a remote migration as part of this work.
- Add indexes only after examining query plans and D1 write costs. Candidate index: `(user_id, expires_at)`; uniqueness of `token_hash` must remain enforced.
- Do not add a foreign key until historical orphan rows and every schema lineage have been checked. If added, test D1/SQLite enforcement and delete semantics explicitly.
- Test upgrade from each supported existing schema, clean install, repeated migration, rollback/recovery strategy, and mixed-version rollout.
- Do not invalidate all existing sessions unexpectedly during rollout. Define a compatibility window and explicit revocation policy.
- Never log cookie values, raw bearer tokens, password hashes, HMAC peppers, encryption keys, or authorization headers.

## 4. Required adversarial tests

- Expired absolute and idle sessions are rejected at boundary times.
- Revoked sessions remain rejected even when a client replays a previously valid cookie.
- Concurrent activity and revocation cannot resurrect a session.
- Rotation is atomic; concurrent refresh attempts cannot create two valid descendants.
- Reuse of a rotated token revokes its family and emits a redacted security event.
- Disabled users, password resets, MFA resets, and role changes invalidate the intended sessions.
- Duplicate, malformed, oversized, percent-encoded, and shadowed cookies fail closed.
- Cross-site POST/PUT/PATCH/DELETE attempts are rejected; same-origin and explicitly supported API clients continue to work.
- Session lookup and cleanup remain tenant-independent and cannot disclose whether another user's token exists.
- Rate limits protect login, refresh, recovery, and revoke-all endpoints without locking out unrelated users.
- Every test runs against the exact PR head SHA in CI.

## 5. Encryption and post-quantum readiness

- Keep TLS protection, storage encryption, and application-level end-to-end encryption distinct in design and claims.
- Classify data first. Use provider-managed encryption at rest as a baseline, not as proof of end-to-end confidentiality.
- For sensitive application payloads, require envelope encryption with authenticated encryption (for example AES-256-GCM), unique nonces, authenticated context binding tenant/object/schema/version, and strict key versioning.
- Data-encryption keys must be wrapped by a managed KMS/HSM-controlled key-encryption key. Keys must never be stored beside ciphertext, exposed to the AI model, or embedded in source code.
- Define rotation, revocation, backup/restore, access separation, and cryptographic erasure before rollout.
- Build a crypto-agility interface and versioned ciphertext envelope. Do not invent a home-grown hybrid KEM or claim application-level post-quantum protection.
- Adopt ML-KEM/ML-DSA only through reviewed, maintained implementations and supported platform primitives. Verify negotiated TLS groups from telemetry; edge TLS does not automatically make stored data or application payloads post-quantum.
- Maintain a migration plan for “harvest now, decrypt later” sensitive data, including retention minimization and re-encryption strategy.

## 6. Nexus Supra authority boundary

Nexus Supra may monitor security signals, correlate redacted events, recommend mitigations, and prepare change proposals. It must not receive raw session tokens, passwords, signing keys, KMS key material, or unrestricted database/network access. Its tools must be default-deny and tenant-scoped. Revocation of sessions, key rotation, permission changes, financial actions, and deployment require separately authorized, action-bound human approval and tamper-evident audit evidence. A kill switch and independent human override are mandatory.

## 7. Release decision

Production remains NO-GO until the code, migrations, adversarial tests, D1 restore drill, key custody, incident response, tenant isolation, legal/privacy review, and independent security review are complete. This specification is a checklist, not evidence that these controls have already been implemented.


## 8. Runtime evidence at the audited candidate

The candidate source file `src/index.js` at this branch's audited snapshot uses `getSessionUser()` to:

- parse the session cookie and hash its bearer token with SHA-256;
- select the session by `token_hash`;
- require `expires_at > CURRENT_TIMESTAMP`;
- require the associated user to have `status = 'active'`.

The authentication query does **not** currently predicate on `last_seen_at`, `idle_expires_at`, or `revoked_at`, and does not update session activity. Therefore idle expiry and revocation timestamps are not runtime-enforced by this resolver, even if similarly named columns exist in another migration lineage or another subsystem. The canonical Preview bootstrap at `migrations-preview-canonical/0000_auth_foundation.sql` defines only `id`, `user_id`, `token_hash`, `expires_at`, and `created_at` for sessions. Do not infer that a later schema or production database is identical without a complete migration inventory.

This source inspection is evidence for the implementation gap, not a claim that the full repository has no other session-related controls. The next implementation must trace every authentication path and every session creation, logout, password-reset, account-disable, and role-change path before choosing an additive schema change. It must include tests proving that every protected route uses the same revocation-aware resolver.


## 9. Migration-lineage audit (2026-12-04)

A repository-tree inspection at this candidate head identified two distinct SQL migration directories and two different Wrangler configurations:

- `migrations-preview-canonical/` contains the ordered canonical Preview chain `0000` through `0023` (24 SQL files). Its `0000_auth_foundation.sql` creates `users` and `sessions`; later canonical files are tested from an empty SQLite database by `tests/test_preview_canonical_migrations.py`.
- `migrations/` contains a separate production/legacy-looking chain `0001` through `0018` (18 SQL files). It contains two different files with the same numeric prefix: `0005_payment_processor_schema.sql` and `0005_payment_runtime_schema.sql`.
- `migrations/0001_core_business_schema.sql` explicitly states that `users` and `sessions` must already exist, but this directory has no `0000_auth_foundation.sql` or other visible auth-foundation migration in the audited tree.
- `wrangler.preview-migrations.jsonc` explicitly sets `migrations_dir` to `migrations-preview-canonical` and names the Preview D1 binding.
- `wrangler.jsonc` declares a production D1 database binding and a Preview binding, but does not declare a `migrations_dir` in the inspected file.
- `tests/test_migrations_sqlite.py` applies the files in `migrations/` in lexicographic order, but deliberately skips `0015_payment_wallet_ledger_scope_guard.sql` until it seeds a legacy opening balance; this test is payment/ledger coverage, not proof of the deployed auth schema.

### Consequence

The repository alone does not establish which exact migration history produced the database currently bound to the Worker, nor whether the separate `migrations/` chain is applied by a deployment workflow, a manual process, or an external baseline. The duplicate `0005` prefix also means a generic numeric migration runner must not be assumed safe for this directory.

### Mandatory evidence before any session migration or runtime change

1. Read-only inspection of every deployment/migration workflow and its exact config, target binding, and command.
2. Obtain the actual schema and migration ledger for each non-production D1 target through an explicitly read-only, authorized procedure; never infer it from repository files.
3. Reconcile the schema with all migration files, fixtures, clean-install tests, and deployed Worker versions.
4. Define a unique, additive migration path for each supported lineage, with tested upgrade, repeated application, rollback/recovery, and mixed-version behavior.
5. Only then implement a shared revocation-aware session resolver and tests proving all protected routes use it.

No remote database was queried or changed during this audit. No migration, deployment, secret, payment, or production setting was modified. Production remains NO-GO.


## 10. Runtime and workflow evidence added after the initial specification audit

Inspected `src/index.js` and the Preview migration files at the candidate branch head:

- `createSession()` creates a 32-byte random bearer token, stores only its SHA-256 digest, and inserts `id,user_id,token_hash,expires_at`.
- `getSessionUser()` resolves the digest, checks absolute `expires_at`, joins the account, and rejects accounts whose status is not `active`.
- The resolver does not currently enforce idle expiry, `last_seen_at`, a revocation timestamp, a session-family generation, or a server-side device/session binding.
- `logout()` deletes only the current token digest. There is no demonstrated revoke-all or family-wide replay/reuse response in the inspected auth flow.
- `login()` removes expired sessions for the same user before creating a new one; it does not revoke all previously valid sessions.
- The inspected auth router exposes login, logout, status, me and bootstrap. No password-reset or authenticated password-change route was found in the inspected auth router segment; a repository-wide lifecycle inventory is still required before concluding none exists elsewhere.
- The canonical `sessions` table has only `id,user_id,token_hash,expires_at,created_at`; no lifecycle columns are present in that baseline.
- Existing cookie controls remain useful: Secure, HttpOnly, SameSite=Lax, host-scoped Path=/, duplicate-cookie rejection and malformed-percent-encoding fail-closed behavior.

### Current CI evidence

After the documentation update, PR #804 head is `c436c02d791a7c62a8b11a81860204de8945a7d3`. GitHub reports the `V7 security regression tests` run `47330003491` completed successfully on that exact head. The exact-checkout assertion, Actionlint, V7 authorization regression suite and cleanup steps all completed successfully. This validates the workflow's selected checks only; it is not a full application security certification or proof of session lifecycle controls.

### Migration workflow pinning caveat

The inspected manual Preview migration workflow checks out a fixed commit (`1fc258c9c8d25e5e7b89241504218bf102afbf27`) and expects the canonical chain through `0022_supra_persisted_approvals.sql`. The current audited candidate tree additionally contains `0023_finance_workspace_entries_append_only.sql`. This is a deliberate/potentially stale pinned migration baseline that must be reconciled before changing or applying any Preview migration. Do not silently update the pin or the expected list: first establish the reviewed migration release and its matching code/config/tests.

### Next safe gate

Perform a complete route and account-lifecycle inventory (including user creation, role changes, disable/reactivate, credential reset, password changes, bootstrap, session creation, logout and all privileged actions), then reconcile the actual Preview D1 migration ledger with the pinned workflow baseline using a specifically authorized read-only audit. No runtime change or remote migration is authorized by this document.

## 11. Repository-wide account lifecycle and browser-origin audit (2026-12-04)

The follow-up inventory covered the complete source tree at the audited #804 candidate head, not only the original authentication router:

- `src/index.js` is the only inspected source module that creates a user or a session. Its only user write found is the atomic first-manager `INSERT ... SELECT ... WHERE NOT EXISTS` used by bootstrap. Its session writes are session creation, deletion of expired rows for the logging-in user, and deletion of the current token digest at logout. No password-change/reset route, role-change route, account disable/reactivate route, revoke-all route, refresh route, or family-rotation route was found in the complete source file.
- `src/accounting-api.js` consumes an already-resolved `auth.user` and `auth.tenant` context. Its accounting queries and writes bind the authenticated tenant ID and enforce tenant-role allowlists; it does not create or mutate global authentication accounts.
- `src/v7-routes.js` checks the resolved authenticated user and manager role for its privileged route families. `src/v7.js` contains role-policy and decision logic, not account/session persistence.
- `src/consolidated-schema-readiness.js` is a schema-readiness helper; no user or session lifecycle writes were found there.
- The canonical Preview auth foundation remains the only inspected canonical migration defining `users` and `sessions`. It has no password-reset state, credential version, session revocation, idle activity, or session-family columns. The distinct `migrations/` directory must not be presumed to be the same deployed lineage.

### Browser CSRF evidence

The outer production-safety handler rejects a mutating request before persistent rate-limit access when `securityOriginAllowed()` rejects its Origin. For cookie-authenticated writes, a missing Origin is rejected. When Origin is present, it must exactly match an explicitly configured entry in `CORS_ORIGIN`. A request without a session cookie and without Origin is permitted by this helper to support non-browser bearer/bootstrap clients; those routes must continue to enforce their own authentication and authorization. The current helper does not independently evaluate `Sec-Fetch-Site`, so Fetch Metadata remains a separate defense-in-depth test/implementation item rather than a control to claim as present.

Regression tests added on the follow-up candidate exercise trusted/untrusted/missing Origin cases, cookie presence, missing CORS configuration, and the requirement that the Origin guard runs before the persistent rate limiter. These are source-level guard tests; they are not browser E2E evidence.

### Explicit account lifecycle blockers

Until the schema lineage is reconciled, do not implement idle expiry, session-family rotation, revoke-all, credential-version invalidation, or password reset by guessing at table shape. The required implementation package remains:

1. Establish one supported auth migration baseline for each actual environment and verify its migration ledger using an explicitly authorized read-only procedure.
2. Design a backwards-compatible additive schema for idle expiry, revocation, session generation, and credential versioning; include index and bounded-cleanup cost review.
3. Add password change/reset and account disable/role-change workflows with recent re-authentication, secure recovery proof, rate limits, audit records, and atomic session invalidation.
4. Add a revoke-all endpoint with step-up authentication and explicit user notification; do not make Nexus Supra the approver.
5. Exercise concurrent login/logout/revoke, stale cookies, account state changes, role downgrade, credential reset, and mixed-version rollout against isolated SQLite/D1 fixtures.
6. Verify all protected route families resolve the same current session and tenant context; caller-supplied tenant/user/role fields must never override authenticated context.

This inventory is bounded to the repository source tree and configuration inspected at the named candidate SHA. It is not a claim that external identity providers, dashboard controls, deployed Worker versions, or live D1 schemas have been inspected.
## 12. Device fingerprint limitation (2026-12-04)

The current `deviceHash()` derives a stable value from the authenticated user ID, `User-Agent`, and `Sec-CH-UA` headers. These headers are client-controlled or spoofable and do not constitute a cryptographic device identity, hardware attestation, passkey, or second authentication factor. The `trusted_devices` record therefore provides a consistency/risk signal only; it must never replace session authentication, identity verification, step-up authentication, or server-side ownership checks. UI/API wording such as `device_bound` must not be interpreted as proof that the physical device is trusted. Before any high-risk mission or financial action relies on device assurance, introduce a reviewed WebAuthn/passkey or managed-device attestation design with recovery, revocation, key rotation, and adversarial tests. Until then, treat the existing fingerprint as low-assurance telemetry.