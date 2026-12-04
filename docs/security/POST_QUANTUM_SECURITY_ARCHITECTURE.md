# BELYBUZ — Post-quantum security and cryptographic agility

Status: architecture and acceptance requirements only. This document does **not** certify the deployed system as post-quantum secure and does not activate cryptographic changes, key rotation, external KMS, TLS settings, or production controls.

## Security objective

Protect confidentiality, integrity, authenticity, availability, and recoverability of customer, worker, company, identity, operational, financial, and audit data against current attacks and plausible future cryptanalytic capabilities, including store-now-decrypt-later collection. No system can honestly promise to be "unbreakable" or immune to every future attack. The objective is layered, independently testable risk reduction and safe migration.

## Cryptographic baseline and post-quantum direction

1. **Do not invent cryptography.** Use only maintained, independently reviewed implementations and provider-supported protocols. Never implement primitives, key exchange, signature verification, nonce generation, or certificate parsing in application code.
2. **Hybrid transport first.** Require modern TLS 1.3 where supported; evaluate provider-supported hybrid post-quantum key establishment (classical + NIST-standardized ML-KEM) at the edge/origin and between internal services. Verify actual negotiated groups in production telemetry before claiming protection. A browser-to-edge PQ handshake alone does not prove every downstream hop is PQ protected.
3. **NIST standards mapping.**
   - FIPS 203 ML-KEM is a key-encapsulation mechanism, not a bulk data-encryption algorithm.
   - FIPS 204 ML-DSA and FIPS 205 SLH-DSA are signature families for future signing and verification use cases.
   - Select parameter sets, libraries, formats, and interoperability profiles only after provider/runtime support, performance, key custody, and independent review are established.
4. **Symmetric data protection.** For application-level envelope encryption, prefer authenticated encryption such as AES-256-GCM (or an approved provider-supported equivalent), unique nonces, authenticated context binding, and independently managed data-encryption keys (DEKs). Use a key-encryption key (KEK) in a managed KMS/HSM where available. Do not store plaintext keys in D1, R2, logs, source control, build artifacts, or AI context.
5. **Crypto-agility.** Every encrypted object must carry a versioned algorithm/key identifier and format metadata. Define dual-read/migration and rollback-safe rotation before deployment. Avoid hard-coded algorithms and irreversible data formats.
6. **Hashing and password storage.** Use platform-standard password hashing with per-user salts and a reviewed work factor; do not use a fast general-purpose hash for passwords. Use SHA-256/384/512 only for appropriate integrity/fingerprinting purposes, with domain separation where protocols require it. Prefer SHA-384/512 or standardized post-quantum signatures for long-lived signing contexts after reviewed support exists.
7. **Backups.** Encrypt backups before leaving the trust boundary, separate backup keys from data keys, restrict restore roles, verify authenticated integrity and retention, and regularly exercise isolated restore. A backup is not safe merely because its bucket is private or region-restricted.

### Cloudflare-specific deployment reality (verified against current provider documentation, 2026-12-04)

- Cloudflare documents hybrid X25519MLKEM768 for inbound TLS 1.3 to proxied hostnames when the client supports it. TLS 1.3 being enabled alone does not prove a particular client negotiated PQ key agreement.
- Cloudflare documents outbound edge-to-origin hybrid key agreement support. Automatic key exchange can prefer PQ hybrid when the origin supports it; disabling classical fallback without checking every origin and external destination can break requests (for example, TLS handshake failures).
- Cloudflare's published product matrix distinguishes visitor-to-edge, internal Cloudflare service connections, edge-to-origin, and Tunnel legs. Do not infer that one protected leg makes the entire application data path post-quantum. Internal service migration is not represented as universally complete.
- Verify actual negotiation using the documented HTTP Requests Logpush fields `ClientTLSKeyExchangeGroup` and `OriginTLSKeyExchangeGroup`, and retain per-hop evidence. A dashboard toggle or provider capability statement is not proof of the negotiated algorithm on this application's traffic.
- Cloudflare Workers Web Crypto documentation currently lists classical Web Crypto algorithms such as AES-GCM, ECDH, ECDSA, HMAC, HKDF and PBKDF2; it does not list ML-KEM or ML-DSA as supported Web Crypto algorithms. Do not attempt to call them through `crypto.subtle` or claim application-level PQ signatures in this Worker without a separately supported, reviewed implementation.
- R2 documentation states that objects are encrypted at rest using provider-managed AES-256 keys. This is a useful platform baseline, but it is not customer-controlled envelope encryption and does not by itself provide post-quantum key management. Confirm product-specific D1 guarantees separately.
- Provider capabilities and product coverage can change. Re-check the current matrix and account/zone settings before implementation, then validate live negotiated key-exchange telemetry.

Provider references:
- https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-cloudflare-products/
- https://developers.cloudflare.com/use-cases/solutions/protect-traffic-post-quantum-encryption/
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
- https://developers.cloudflare.com/r2/reference/data-security/

## Data classification and protection boundaries

- **Restricted:** credentials, session secrets, identity documents, payment/PSP tokens, financial evidence, recovery secrets, encryption keys. Minimize collection; encrypt at application layer where justified; never log.
- **Confidential:** customer/worker/company PII, messages, complaints, disputes, operational case details. Tenant-scoped authorization plus encryption in transit and at rest; consider field/object envelope encryption for high-impact fields.
- **Internal:** operational metadata, security events, non-public configuration. Least privilege, integrity controls, retention limits.
- **Public:** explicitly approved catalog and marketing content only.

D1 and R2 platform encryption at rest is a baseline, not a substitute for application-level key separation, tenant authorization, access logging, and restore controls. Confirm the exact provider guarantees and contractual scope before relying on them.

## Key custody and lifecycle

- Use a managed KMS/HSM or dedicated secrets/key-management service; separate production, staging, preview, and development keys and accounts.
- Apply least privilege, workload identity, short-lived credentials, key-use policies, audit every administrative/key operation, and require dual control for high-impact production key actions.
- Separate KEKs, DEKs, webhook secrets, session-signing secrets, and backup keys. Never reuse one secret across purposes or environments.
- Rotation must support overlapping key versions, explicit activation/retirement windows, revocation, compromise response, and tested recovery. Rotation without a decryptability/recovery plan is a data-loss risk.
- No key material in GitHub Actions logs, artifacts, PR comments, client bundles, D1/R2 plaintext columns, or prompts to Nexus Supra.

## Application and infrastructure controls

- **Identity/session:** secure, HttpOnly, SameSite cookies; CSRF protections for state changes; session rotation/revocation; short-lived scoped tokens; MFA for privileged operators; step-up authorization for payouts, key operations, exports, and role changes.
- **Authorization:** deny by default; server-derived tenant and actor scope; object-level authorization on every read/write; no trust in caller-supplied role, tenant, price, paid state, settlement, or ownership.
- **Financial integrity:** append-only ledger, atomic compare-and-set state transitions, server-verified PSP evidence, idempotency bound to owner + amount + currency + operation, independent reconciliation. Keep financial webhook settlement blocked until these conditions and provider-specific signature/replay validation are complete.
- **Webhooks/API:** strict body limits, schema allowlists, provider-native signature verification, timestamp tolerance, replay protection, idempotency, rate limits, abuse controls, and generic errors. The current project HMAC is not a substitute for a provider's official signature protocol.
- **Tenant isolation:** query-level tenant predicates, ownership checks, no cross-tenant identifiers, adversarial cross-tenant tests, and explicit data-export boundaries.
- **Supply chain:** pinned action versions/SHAs, dependency lockfiles, automated vulnerability and secret scanning, SBOM, provenance/attestation where supported, protected branches, reviewed changes, reproducible builds, and exact-commit CI.
- **Runtime:** least-privilege service bindings, separate environments, no public administrative routes, rate limits, WAF/bot controls where available, safe error handling, security headers, dependency update policy, and monitored resource ceilings.
- **Data lifecycle:** minimization, retention/deletion schedules, export controls, immutable security audit, backup expiry, and verified deletion from replicas/backups according to policy and legal obligations.

## Nexus Supra — bounded security operator

Nexus Supra may correlate telemetry, detect anomalies, explain risk, propose containment, open an incident, and prepare a reviewed change. It must not be a root principal.

Mandatory constraints:
- Read-only by default; explicit allowlisted tools and narrowly scoped workload identities.
- No direct access to plaintext secrets, raw key material, production payment credentials, or unrestricted customer data.
- No self-granted permissions, policy edits, disabling controls, production deployment, key destruction/rotation, payouts, refunds, or data exports.
- Human approval and dual control for high-impact actions; emergency automation limited to pre-approved reversible containment (for example, rate-limit or temporary quarantine) with audit and expiry.
- Treat prompts, uploaded files, webhooks, and customer content as untrusted input; defend against prompt injection and tool-output manipulation.
- Log decision evidence, policy version, action, actor, approval, and outcome without logging sensitive payloads.
- Fail closed if policy, identity, audit, or approval services are unavailable.

## Threat model and validation programme

Test at minimum: credential stuffing, session theft/fixation, CSRF, XSS, SQL injection, SSRF, path traversal, insecure direct object references, tenant escape, privilege escalation, replay, webhook spoofing, race conditions, duplicate settlement, payout abuse, malicious uploads, deserialization/parser abuse, denial of service, dependency compromise, CI secret exfiltration, compromised operator account, backup theft, key compromise, insider misuse, prompt injection, model/tool abuse, and store-now-decrypt-later exposure.

Required gates before any production security claim:
1. Inventory data flows, classifications, processors, trust boundaries, secrets, and cryptographic dependencies.
2. Confirm provider/runtime support and negotiated TLS groups end-to-end; retain test evidence.
3. Threat-model and independently review crypto design, key custody, algorithm choices, formats, and migration.
4. Build tests for tenant isolation, access control, replay, atomicity, rate limiting, backup integrity, restore, key rotation, revocation, and failure modes.
5. Run dependency/SAST/secret scanning, DAST, infrastructure configuration review, and an independent penetration test with remediation evidence.
6. Verify incident response, key-compromise playbook, disaster recovery, restore objectives, and security monitoring.
7. Obtain legal/privacy review, processor and data-residency confirmation, and explicit release approval.

## Current implementation boundary / release gate

This proposal is **not implemented cryptography**. Until an approved design, provider capability, managed key custody, migration plan, tests, and independent review exist:
- Do not claim post-quantum protection, end-to-end encryption, or immunity to quantum attacks.
- Do not silently change existing ciphertext, keys, TLS, or production secrets.
- Do not deploy, merge, enable real payments, or run remote migrations.
- Keep production and financial execution NO-GO.

## Delivery sequence

P0: inventory and threat model; close webhook body-limit regression tests; provider-native webhook verification; secrets and environment separation.
P1: managed key custody, envelope-encryption prototype in isolated test environment, crypto-agility metadata and rotation/recovery tests.
P2: provider-supported hybrid PQ TLS validation across each hop; assess ML-KEM/ML-DSA/SLH-DSA use cases and interoperability.
P3: backup encryption and isolated restore proof; independent penetration test; incident response and operational acceptance.
P4: staged rollout only after all gates, explicit approval, monitoring, and rollback plan.
