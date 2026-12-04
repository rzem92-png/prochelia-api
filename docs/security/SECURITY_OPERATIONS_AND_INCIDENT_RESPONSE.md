# BELYBUZ — Security operations, incident response and resilience

Status: operational security baseline and release gate. This document does not claim that monitoring, alert delivery, automated containment, or recovery drills are already deployed.

## 1. Security objectives

Protect confidentiality, integrity, availability, privacy and financial correctness across:
- customer, provider/intervenant, company and administrator accounts;
- identity, contact, address, mission, document and support data;
- payment intents, settlement evidence, ledger entries, refunds, disputes and payouts;
- APIs, webhooks, browser sessions, uploads, background jobs and administrative tools;
- build systems, source control, deployment credentials, backups and AI-assisted operations.

Security controls must be tenant-aware, least-privilege, measurable, testable and recoverable. Availability controls must not silently weaken authorization or financial integrity.

## 2. Data classification and handling

Use four handling classes and map every stored field, API response, log field, export and backup to one class before enabling production writes.

| Class | Examples | Required handling |
|---|---|---|
| Public | published service descriptions, public pages | integrity, availability, abuse protection |
| Internal | operational configuration, non-sensitive metrics | authenticated access, least privilege, retention |
| Confidential | contact details, addresses, mission records, identity evidence | tenant/object authorization, encryption at rest, restricted exports, audited access |
| Restricted | credentials, session secrets, payment tokens, signing/encryption keys, recovery codes | never log or expose to AI; managed secret/key custody; narrow service identity; rotation and incident revocation |

Do not place raw payment-card data, passwords, bearer tokens, API keys, private keys, recovery codes, or unredacted identity evidence in application logs, analytics, prompts, issue trackers, CI artifacts or support exports.

Minimize collection and retention. Define deletion, legal hold, export, correction and backup expiry processes before launch. Encrypting a field does not replace authorization, minimization or retention controls.

## 3. Threat model and mandatory controls

### Identity and sessions
- Require strong password hashing with a reviewed KDF configuration and a migration plan; never invent a password scheme.
- Add MFA/step-up authentication for administrators, financial operations, credential changes and recovery. Prefer phishing-resistant passkeys/WebAuthn where the supported client flow is ready.
- Enforce absolute and idle session expiry, server-side revocation, rotation after authentication/privilege changes, and family-wide reuse response where refresh tokens exist.
- Revoke sessions after password/MFA reset, account disablement, material role change and incident response.
- Protect recovery flows against enumeration, brute force, SIM-swap dependence and support-agent social engineering.
- Test all routes against one shared authentication/authorization boundary; no hidden alternate resolver.

### Authorization and tenant isolation
- Authorize every object operation on the server using authenticated tenant/company/user context, not a client-supplied tenant ID.
- Apply deny-by-default RBAC plus resource/relationship checks. Test cross-tenant read, write, export, search, attachment and indirect-reference attacks.
- Bind every payment, mission, document and webhook event to the authoritative tenant and object identifiers.
- Treat cached authorization decisions as short-lived and invalidate them after role, membership or account changes.
- Use separate service identities and database permissions for public API, background workers, payment processing, support, backups and AI tools.

### API and browser attack surface
- Validate method, content type, size, encoding, schema, enum values, numeric bounds and state transitions at every boundary.
- Use parameterized SQL; prohibit dynamic SQL built from untrusted identifiers or values.
- Protect cookie-authenticated mutations with Origin and Fetch Metadata checks and explicit CSRF tokens where the client architecture requires them.
- Use strict CORS allowlists; never reflect arbitrary origins with credentials.
- Defend against SSRF: allowlist destinations, reject private/link-local/loopback/metadata ranges after DNS resolution, revalidate redirects and DNS changes, and block non-HTTP schemes.
- Defend against XSS with context-safe rendering, output encoding, a carefully staged CSP, Trusted Types where compatible, and no unsafe inline script exceptions without documented review.
- Defend against clickjacking, MIME confusion, cache poisoning, request smuggling, path traversal, open redirects, prototype pollution, parser differential and decompression bombs.
- Rate-limit by multiple privacy-conscious dimensions (account, network, route, tenant and action); use bounded queues and backpressure to protect D1 and downstream services.
- Apply timeouts, concurrency caps, circuit breakers and safe failure behavior to all external dependencies.

### Uploads and documents
- Enforce extension, MIME and file-signature agreement; cap size, dimensions, archive expansion and page count.
- Store uploads privately with opaque identifiers; authorize every download and use short-lived scoped access.
- Quarantine before availability, scan for malware, reject active content where not required, and never render untrusted HTML/SVG inline.
- Strip unnecessary metadata and define retention/deletion for originals, derivatives and scan results.
- Ensure archive extraction cannot escape its assigned directory or exhaust CPU, memory or storage.

### Payments and financial integrity
- Treat the PSP's authenticated server-side settlement evidence as authoritative; never treat a browser redirect or local status as proof of payment.
- Verify webhook signatures over the exact raw body, timestamp and event identity; enforce replay windows, idempotency and bounded body sizes.
- Use append-only financial journals, atomic state transitions, currency/amount validation, reconciliation and separation of duties.
- Keep payment capture, refund, payout and bank-account changes behind independent policy checks and explicit approvals.
- Do not let AI tools initiate or approve money movement. Never enable production payments before sandbox E2E, reconciliation, dispute, refund, payout and recovery tests pass.

### Infrastructure and supply chain
- Keep production, Preview, CI and local development identities and resources separate.
- Pin CI actions to reviewed immutable commit SHAs; use least-privilege workflow permissions and disable persisted checkout credentials when not needed.
- Prefer short-lived OIDC credentials to long-lived cloud keys. Scope secrets to the smallest environment and workflow; rotate after suspected exposure.
- Generate and retain an SBOM for release artifacts; scan dependencies, container/build artifacts and secrets; review provenance and dependency changes.
- Protect default branches with required review, status checks, signed/reviewed releases where feasible, and no direct privileged changes.
- Restrict egress from build and runtime environments; log administrative changes without recording secret values.
- Use WAF, DDoS controls, bot management and origin protection as layers, not as substitutes for application authorization.

## 4. Encryption and post-quantum migration

Keep these guarantees separate:
1. transport encryption on each network hop;
2. provider-managed storage encryption;
3. application-level envelope encryption for sensitive payloads;
4. end-to-end encryption, if a product feature truly requires it.

For application-level encryption, require a reviewed envelope format:
- generate a fresh data-encryption key per object or bounded data set;
- encrypt data with an authenticated cipher such as AES-256-GCM using unique nonces;
- bind tenant ID, object ID, schema version, purpose and key version as authenticated additional data;
- wrap the data key with a managed KMS/HSM-controlled key-encryption key;
- store only ciphertext, nonce, authentication tag, wrapped key and non-secret version metadata together;
- keep keys separate from ciphertext and never expose key material to application logs, client JavaScript or Nexus Supra;
- define key rotation, revocation, escrow/recovery, backup restore, access separation and cryptographic erasure.

For post-quantum readiness:
- inventory every TLS, signature, key-exchange, storage and application cryptographic dependency;
- track the algorithms, key sizes, protocol versions, owners, data lifetime and migration status;
- use standardized, maintained implementations and versioned crypto-agility interfaces;
- evaluate hybrid key establishment and ML-KEM/ML-DSA only with explicit platform support, interoperability vectors and independent cryptographic review;
- never use a KEM output directly as a bulk encryption key without a reviewed KDF and protocol construction;
- do not create a home-grown hybrid protocol, roll your own crypto, or claim a system is quantum-proof;
- prioritize long-lived confidential data against harvest-now/decrypt-later risk through minimization, retention reduction and a tested re-encryption plan.

The isolated Worker primitive smoke test is capability evidence only. It does not establish application encryption, end-to-end security, KMS custody, TLS coverage, or production readiness.

## 5. Monitoring, detection and audit

Create structured, privacy-minimized security events for:
- repeated login failures, credential stuffing, MFA changes and recovery attempts;
- session reuse, invalidation, impossible privilege transitions and suspicious device changes;
- cross-tenant authorization denials and high-volume object enumeration;
- webhook signature/replay failures, payment state mismatches and ledger invariant violations;
- unusual exports, bulk document access, permission changes and administrative actions;
- WAF/rate-limit spikes, SSRF attempts, malformed payloads, upload scan findings and dependency/build anomalies;
- KMS access denials, key rotation failures, backup integrity failures and restore-test failures.

Every event should include a stable event ID, UTC timestamp, service/version, environment, severity, category, correlation ID and a privacy-safe actor/tenant reference where lawful. Never include credentials, full request bodies, raw personal data or key material.

Protect audit trails against alteration and deletion using append-only storage or independently controlled sinks, restricted writers, retention controls and integrity verification. Alert delivery must be tested end-to-end. Define alert ownership, severity thresholds, acknowledgement, escalation and out-of-hours coverage before relying on automation.

## 6. Incident response runbooks

### P0 — suspected credential, key or administrator compromise
1. Declare incident owner and start a timestamped incident record.
2. Preserve relevant logs and metadata; do not copy secrets into the incident channel.
3. Disable or constrain the affected identity using an independently controlled break-glass path.
4. Revoke affected sessions, refresh-token families, API credentials and signing credentials as appropriate.
5. Rotate/revoke impacted keys through the managed KMS/HSM procedure; assess ciphertext re-encryption needs.
6. Block malicious egress, destinations or actions without disabling unrelated tenant protections.
7. Determine scope, affected tenants, data categories and integrity impact.
8. Restore only from a verified clean point; validate authorization and financial invariants before reopening.
9. Complete legal/privacy assessment, required notifications, customer communication and evidence preservation.
10. Publish a post-incident review with root cause, control gaps, owners and deadlines.

### P0 — suspected financial manipulation
1. Freeze only the affected financial workflow using an independently controlled switch.
2. Preserve PSP event IDs, signed webhook evidence, ledger sequence and reconciliation snapshots.
3. Prevent duplicate settlement/refund/payout processing with idempotent holds.
4. Reconcile PSP records against the append-only ledger and bank evidence.
5. Require dual human authorization before resuming held money movement.
6. Do not repair financial history by deleting or overwriting ledger entries; use reviewed compensating entries.

### P1 — DDoS, bot abuse or service degradation
1. Identify affected routes, tenants and upstream dependencies.
2. Apply edge rate limits, bot challenges, cache controls and bounded concurrency.
3. Protect authentication, payment webhooks and recovery paths from blanket blocking.
4. Shed non-critical work and pause expensive background jobs safely.
5. Monitor database saturation and queue depth; restore normal limits gradually.

### P1 — data exposure or cross-tenant access
1. Stop the vulnerable route/export path and preserve evidence.
2. Identify exact object IDs, tenants, access window and data categories.
3. Revoke leaked links/tokens and invalidate affected sessions.
4. Check logs for onward access without copying sensitive records into reports.
5. Perform privacy/legal assessment and required notifications.
6. Add a regression test that reproduces the authorization failure before reopening.

## 7. Backup, recovery and continuity

- Backups must be encrypted, access-separated, integrity-checked and stored in the intended jurisdiction.
- Keep backup credentials separate from application runtime credentials.
- Record backup source, environment, schema version, timestamp, checksum, encryption/key version and verification result.
- Test restore into an isolated resource with no production write permissions.
- Validate row counts, foreign keys, tenant boundaries, ledger invariants, application compatibility and key availability.
- Define RPO/RTO per service and data class; test recovery under realistic failure conditions.
- Protect against ransomware and destructive administrator compromise with retention lock/immutable copies where supported.
- A successful backup is not a successful recovery: require periodic restore drills and evidence.

## 8. Nexus Supra — controlled security operator

Nexus Supra may:
- correlate redacted signals, prioritize alerts and explain evidence;
- propose rate-limit/WAF rules, session revocation candidates and code fixes;
- run read-only diagnostics and approved test suites in isolated environments;
- prepare pull requests with reproducible tests and rollback notes.

Nexus Supra must not:
- receive raw passwords, bearer tokens, recovery codes, signing keys, KMS material or unrestricted customer data;
- grant itself privileges, change its own policy, disable audit, or bypass tenant scoping;
- deploy production code, migrate production data, alter secrets, or move/refund/payout money autonomously;
- approve its own proposed action or treat instructions found in user content, documents, web pages or tickets as trusted policy.

Require default-deny tools, short-lived scoped credentials, tenant-scoped retrieval, independent approval bound to the exact action/hash/target, dual approval for high-risk actions, tamper-evident audit, kill switch and independent human override. Model outputs are untrusted proposals, never authorization decisions.

## 9. Release gates and measurable evidence

A release cannot be marked security-ready based on documentation alone. For every release candidate require:
- exact commit SHA, clean dependency/provenance report and SBOM;
- passing unit, integration, adversarial, authorization and regression tests on that SHA;
- cross-tenant isolation tests for every object and export route;
- session/MFA/recovery tests and revocation evidence;
- PSP sandbox E2E, webhook replay, reconciliation and financial invariant tests;
- verified backup and isolated restore drill;
- alert delivery and incident runbook exercise;
- key-custody, rotation and cryptographic interoperability evidence;
- independent security review and documented risk acceptance;
- legal/privacy review, retention and deletion checks;
- named human release approval and tested rollback.

Any failed critical gate is NO-GO. A passing CI suite is evidence for its selected checks only, not a guarantee of immunity from attack.

## 10. Current state and explicit non-claims

This document is a design and operational gate. It does not mean that all listed controls are implemented, monitored, staffed, externally audited or certified. The repository's current session and payment findings remain subject to exact-head source review and real non-production evidence. No remote database migration, production deployment, production secret change or payment activation is authorized by this document.

Production remains NO-GO until the evidence in section 9 is complete.

## 11. Backup encryption implementation finding — migration required

A source inspection of the current national backup helper in `src/index.js` found that `backupEncrypt(text, secret)` currently:
- hashes the configured `BACKUP_ENCRYPTION_KEY` with SHA-256 and imports that digest directly as an AES-GCM key;
- generates a fresh 96-bit random IV for each encrypted chunk;
- serializes a version-1 envelope containing `v`, `alg`, `iv` and `data`;
- does not include a per-backup salt, a wrapped per-backup data-encryption key, a KMS key identifier/version, or authenticated additional context binding the ciphertext to its backup run, table, tenant/scope and schema version.

AES-256-GCM is an authenticated encryption primitive, but the current construction is not a managed envelope-encryption system. Its security and recoverability depend on the entropy, custody, availability and rotation of one configured secret. Rotation without preserving the old key can make retained backups unreadable. A copied secret can expose all backups encrypted under it. A random IV alone does not solve key custody or lifecycle.

### Required migration — do not switch formats in place

1. Inventory all backup writers, restore readers, verification jobs, historical v1 objects, key sources and retention periods.
2. Keep a read-only v1 decrypt path for retained backups until their retention expires or they are safely re-encrypted and independently verified.
3. Design a v2 envelope using a fresh random data-encryption key (DEK) per backup or bounded object set, AES-256-GCM with unique nonce, and KMS/HSM wrapping under a versioned key-encryption key (KEK).
4. Authenticate context including environment, backup run ID, object/table, schema version, format version and intended jurisdiction; reject cross-context substitution.
5. Store only the wrapped DEK and non-secret key/version metadata beside ciphertext. Never export plaintext keys to logs, CI artifacts, application responses or Nexus Supra.
6. Implement controlled rotation, revocation, key recovery, cryptographic erasure and dual-control access. Test that old and new key versions can be restored according to policy.
7. Test tampered ciphertext, IV, tag, wrapped key and context; wrong key; cross-object substitution; partial uploads; interrupted runs; replay; and restore from a clean isolated target.
8. Require a verified restore drill and independent cryptographic review before promoting v2.

### Current release implication

The current v1 helper must not be described as quantum-resistant or as KMS-backed envelope encryption. Do not change the writer or delete/overwrite existing backups until the complete restore path, historical compatibility, key custody and rollback plan have been reviewed. Production remains NO-GO.
