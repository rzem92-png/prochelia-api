# BELYBUZ — Post-quantum security and cryptographic agility

Status: architecture and acceptance requirements only. This document does **not** certify the deployed system as post-quantum secure and does not activate cryptographic changes, key rotation, external KMS, TLS settings, or production controls.

## Security objective

Protect confidentiality, integrity, authenticity, availability, and recoverability of customer, worker, company, identity, operational, financial, and audit data against current attacks and plausible future cryptanalytic capabilities, including store-now-decrypt-later collection. No system can honestly promise to be "unbreakable" or immune to every future attack. The objective is layered, independently testable risk reduction and safe migration.

## Cryptographic standards and design

1. **Do not invent cryptography.** Use maintained, independently reviewed implementations and provider-supported protocols. Never implement primitives, key exchange, signature verification, nonce generation, or certificate parsing in application code.
2. **Hybrid transport first.** Require modern TLS 1.3 where supported; evaluate provider-supported hybrid post-quantum key establishment (classical + NIST-standardized ML-KEM) at the edge/origin and between internal services. Verify actual negotiated groups per hop before claiming protection. A browser-to-edge PQ handshake alone does not prove every downstream hop is PQ protected.
3. **NIST standards mapping.**
   - FIPS 203 ML-KEM is a key-encapsulation mechanism, not bulk data encryption.
   - FIPS 204 ML-DSA and FIPS 205 SLH-DSA are post-quantum signature families.
   - ML-KEM-768/1024 and ML-DSA parameter sets require protocol, interoperability, performance, custody, and independent review before production use.
4. **Application data encryption.** Use authenticated encryption such as AES-256-GCM (or an approved equivalent), unique nonces, authenticated context binding (tenant/object/schema/version), and versioned ciphertext envelopes. ML-KEM establishes shared key material; it does not encrypt payloads by itself. Use a reviewed construction such as HPKE only when its selected PQ suite is supported, interoperable, and independently reviewed.
5. **Key custody.** Wrap data-encryption keys using a managed KMS/HSM-controlled key-encryption key. Separate production, staging, preview, and development keys. Define rotation, revocation, compromise response, backup/restore, dual control, and cryptographic erasure before rollout. Never store plaintext keys in D1, R2, logs, source control, build artifacts, or AI context.
6. **Crypto-agility.** Every encrypted object carries a versioned algorithm/key identifier and format metadata. Define dual-read/migration and rollback-safe rotation before deployment.
7. **Password storage and integrity.** Passwords require a reviewed password-hashing scheme with per-user salts and a calibrated work factor; do not use fast general-purpose hashes for passwords. Use hash/signature algorithms only for their intended protocol roles.
8. **Backups.** Encrypt backups before leaving the trust boundary, separate backup keys from data keys, restrict restore roles, verify authenticated integrity and retention, and regularly exercise isolated restore.

## Cloudflare-specific deployment reality (verified 2026-12-04)

### Transport layer

- Cloudflare documents hybrid X25519MLKEM768 for TLS connections where the client/origin supports it. TLS 1.3 being enabled alone does not prove a particular client negotiated PQ key agreement.
- Distinguish visitor-to-edge, edge-to-origin, internal Cloudflare service connections, Tunnel legs, and third-party destinations. Do not infer that one protected leg makes the entire application data path post-quantum.
- Verify actual negotiated groups using Cloudflare's documented HTTP Requests Logpush fields `ClientTLSKeyExchangeGroup` and `OriginTLSKeyExchangeGroup`, and retain per-hop evidence. A dashboard setting or provider capability statement is not proof of this application's negotiated algorithm.

### Workers application cryptography — important October 2026 update

Cloudflare announced on 1 October 2026 that Workers Web Crypto can expose post-quantum primitives behind the opt-in compatibility flag `webcrypto_modern_algorithms`. Current provider documentation lists:

- ML-KEM-768 and ML-KEM-1024 for key encapsulation/decapsulation.
- ML-DSA-44, ML-DSA-65, and ML-DSA-87 for signing/verification.
- `SubtleCrypto.supports()`, `getPublicKey()`, and JWK support for the documented modern algorithms.

Important limits:

- This API is opt-in and based on an evolving draft; feature-detect support and pin/test the exact Workers compatibility date and runtime behavior.
- ML-KEM only establishes shared secret material. It is not payload encryption and does not by itself define a complete secure protocol.
- Cloudflare's initial modern-algorithms support does not itself provide HPKE or a complete application encryption protocol. A reviewed HPKE implementation/protocol and AEAD key schedule are still required.
- ML-KEM-512 is not listed as supported. Do not assume browser, Node, other runtimes, or all Worker environments expose the same API.
- No application-level PQ encryption or signature control is implemented in this project merely because the runtime exposes these primitives.
- Do not enable the compatibility flag in the production configuration until isolated compatibility tests, protocol review, interoperability tests, key custody, performance analysis, rollback, and independent review pass.

References:
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
- https://developers.cloudflare.com/changelog/post/2026-09-28-webcrypto-modern-algorithms/
- https://blog.cloudflare.com/workers-ml-kem-ml-dsa-support/
- https://developers.cloudflare.com/ssl/post-quantum-cryptography/
- https://csrc.nist.gov/pubs/fips/203/final
- https://csrc.nist.gov/pubs/fips/204/final
- https://csrc.nist.gov/pubs/fips/205/final

### R2 and database storage

R2 provider-managed encryption at rest is a platform baseline, not customer-controlled envelope encryption or application-level end-to-end encryption. Confirm current D1/R2 guarantees, contractual scope, and data-residency requirements. Do not claim stored D1/R2 data is post-quantum encrypted merely because transport TLS is hybrid or storage is encrypted at rest.

## Data classification and protection boundaries

- **Restricted:** credentials, session secrets, identity documents, payment/PSP tokens, financial evidence, recovery secrets, encryption keys. Minimize collection; encrypt at application layer where justified; never log.
- **Confidential:** customer/worker/company PII, messages, complaints, disputes, operational case details. Tenant-scoped authorization plus encryption in transit and at rest; consider field/object envelope encryption for high-impact fields.
- **Internal:** operational metadata, security events, non-public configuration. Least privilege, integrity controls, retention limits.
- **Public:** explicitly approved catalog and marketing content only.

D1/R2 platform encryption at rest is a baseline, not a substitute for application-level key separation, tenant authorization, access logging, and restore controls.

## Application and infrastructure controls

- **Identity/session:** secure HttpOnly SameSite cookies; CSRF protections; session rotation/revocation; short-lived scoped tokens; MFA for privileged operators; step-up authorization for payouts, key operations, exports, and role changes.
- **Authorization:** deny by default; server-derived tenant and actor scope; object-level authorization on every read/write; no trust in caller-supplied role, tenant, price, paid state, settlement, or ownership.
- **Financial integrity:** append-only ledger, atomic compare-and-set state transitions, server-verified PSP evidence, idempotency bound to owner + amount + currency + operation, independent reconciliation.
- **Webhooks/API:** strict body limits, schema allowlists, provider-native signature verification, timestamp tolerance, replay protection, idempotency, rate limits, abuse controls, and generic errors. Project HMAC is not a substitute for a provider's official signature protocol.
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
- Human approval and dual control for high-impact actions; emergency automation limited to pre-approved reversible containment with audit and expiry.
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
P1: test Workers PQ primitive support in isolated Preview with feature detection; prototype a reviewed PQ/hybrid HPKE envelope without production data or keys; measure payload size, CPU, and interoperability.
P2: managed key custody, envelope-encryption prototype, versioned ciphertext metadata, rotation/recovery tests, and per-hop hybrid TLS validation.
P3: backup encryption and isolated restore proof; independent penetration test; incident response and operational acceptance.
P4: staged rollout only after all gates, explicit approval, monitoring, and rollback plan.
