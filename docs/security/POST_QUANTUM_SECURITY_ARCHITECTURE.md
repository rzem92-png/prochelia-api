# BELYBUZ — Post-quantum security and cryptographic agility

Status: architecture and acceptance requirements only. This document does not certify the deployed system as post-quantum secure and does not activate cryptographic changes, key rotation, KMS, TLS settings, or production controls.

## Objective and limits

Protect confidentiality, integrity, authenticity, availability and recovery against current attacks and plausible future cryptanalytic capabilities, including store-now-decrypt-later collection. No system can honestly be called unbreakable. The objective is layered, independently testable risk reduction and safe migration.

## Cryptographic standards

- Do not invent cryptography or implement primitives, key exchange, signature verification, nonce generation or certificate parsing in application code. Use maintained, independently reviewed implementations.
- FIPS 203 ML-KEM is key encapsulation, not bulk encryption. FIPS 204 ML-DSA and FIPS 205 SLH-DSA are post-quantum signature families.
- Evaluate hybrid TLS 1.3 key establishment (classical + standardized ML-KEM) at visitor-edge, edge-origin, internal-service and third-party hops independently. TLS 1.3 alone is not proof of PQ negotiation. Retain negotiated-group evidence per hop.
- For application payloads, use authenticated encryption such as AES-256-GCM, unique nonces, authenticated context binding (tenant/object/schema/version), and versioned ciphertext envelopes. ML-KEM establishes shared key material; it does not encrypt payloads. A reviewed HPKE construction and AEAD key schedule are required; do not improvise a hybrid KEM.
- Wrap DEKs with a managed KMS/HSM-controlled KEK. Separate environments and key purposes. Define rotation, revocation, compromise response, backup/restore, dual control and cryptographic erasure before rollout. Never place plaintext keys in D1, R2, logs, source control, build artifacts or AI context.
- Every ciphertext must carry a versioned algorithm/key identifier and format metadata. Define dual-read migration and rollback-safe rotation.
- Passwords require reviewed password hashing with per-user salts and calibrated work factor; fast general-purpose hashes are unsuitable.
- Encrypt backups before they leave the trust boundary; separate backup keys; restrict restore roles; verify integrity, retention and isolated recovery.

## Cloudflare Workers capability note — 2026-12-04

Cloudflare announced Workers Web Crypto post-quantum primitives behind opt-in compatibility flag `webcrypto_modern_algorithms`. Documented algorithms include ML-KEM-768/1024 and ML-DSA-44/65/87, with support helpers including `SubtleCrypto.supports()`, `getPublicKey()` and JWK support.

This is opt-in and evolving. Feature-detect and pin/test the compatibility date and runtime. ML-KEM is not a complete payload-encryption protocol; the initial primitives do not themselves provide HPKE. Do not assume browser, Node or all Worker environments expose the same APIs. Do not enable the flag in production until isolated compatibility/interoperability tests, protocol review, custody, performance, rollback and independent review pass.

References:
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
- https://developers.cloudflare.com/changelog/post/2026-09-28-webcrypto-modern-algorithms/
- https://blog.cloudflare.com/workers-ml-kem-ml-dsa-support/
- https://developers.cloudflare.com/ssl/post-quantum-cryptography/
- https://csrc.nist.gov/pubs/fips/203/final
- https://csrc.nist.gov/pubs/fips/204/final
- https://csrc.nist.gov/pubs/fips/205/final

Cloudflare hybrid TLS capabilities must be verified per connection using documented telemetry such as `ClientTLSKeyExchangeGroup` and `OriginTLSKeyExchangeGroup`. Edge protection does not prove all downstream hops are PQ. R2 provider-managed encryption at rest is not customer-controlled envelope encryption or application-level end-to-end encryption. Confirm D1/R2 guarantees and contractual scope separately.

## Data classification

- Restricted: credentials, sessions, identity documents, payment/PSP tokens, financial evidence, recovery secrets and keys. Minimize; encrypt at application layer where justified; never log.
- Confidential: customer/worker/company PII, messages, complaints, disputes and case details. Tenant-scoped authorization plus transport/storage encryption; consider field/object envelope encryption.
- Internal: operational metadata, security events and non-public configuration. Least privilege, integrity and retention limits.
- Public: explicitly approved catalog and marketing content only.

Platform encryption at rest does not replace key separation, tenant authorization, access logging or restore controls.

## Application and infrastructure controls

- Identity: secure HttpOnly SameSite cookies, CSRF defenses, session rotation/revocation, short-lived scoped tokens, MFA and step-up authorization for payouts, key operations, exports and role changes.
- Authorization: deny by default; derive tenant/actor server-side; object-level checks on every read/write; never trust caller-supplied role, tenant, price, paid state, settlement or ownership.
- Finance: append-only ledger, atomic compare-and-set transitions, server-verified PSP evidence, idempotency bound to owner + amount + currency + operation, independent reconciliation.
- Webhooks/API: strict body limits, schema allowlists, provider-native signature verification, timestamp tolerance, replay protection, idempotency, rate limits and generic errors. Project HMAC is not a substitute for provider-native signature protocols.
- Tenant isolation: query predicates, ownership checks, cross-tenant adversarial tests and explicit export boundaries.
- Supply chain: pinned action SHAs, lockfiles, dependency/secret scanning, SBOM, provenance where supported, protected branches, reviewed changes and exact-commit CI.
- Runtime: least-privilege bindings, environment separation, no public admin routes, WAF/bot controls where available, safe errors and monitored resource ceilings.
- Data lifecycle: minimization, retention/deletion schedules, export controls, tamper-evident audit, backup expiry and verified deletion from replicas/backups per legal policy.

## Nexus Supra authority boundary

Nexus Supra may correlate telemetry, detect anomalies, explain risk, propose containment, open incidents and prepare reviewed changes. It is not a root principal.

- Read-only by default; allowlisted tools and narrowly scoped workload identities.
- No raw secrets, key material, production payment credentials or unrestricted customer data.
- No self-granted permissions, policy edits, disabling controls, production deployment, key destruction/rotation, payouts, refunds or exports.
- Human approval and dual control for high-impact actions. Emergency automation only for pre-approved reversible containment with audit and expiry.
- Treat prompts, uploads, webhooks and customer content as untrusted; defend against prompt injection and tool-output manipulation.
- Record policy version, action, actor, approval and outcome without sensitive payloads.
- Fail closed if policy, identity, audit or approval services fail.

## Threat model and acceptance

Test credential stuffing, session theft/fixation, CSRF, XSS, SQL injection, SSRF, path traversal, IDOR, tenant escape, privilege escalation, replay, webhook spoofing, race conditions, duplicate settlement, payout abuse, malicious uploads, parser abuse, DoS, dependency compromise, CI secret exfiltration, compromised operators, backup/key theft, insider misuse, prompt injection, model/tool abuse and store-now-decrypt-later exposure.

Before any production security claim:
1. Inventory data flows, classifications, processors, trust boundaries, secrets and crypto dependencies.
2. Confirm runtime support and negotiated TLS groups end-to-end with evidence.
3. Independently review crypto design, key custody, algorithms, formats and migration.
4. Test tenant isolation, access control, replay, atomicity, rate limiting, backup integrity, restore, key rotation, revocation and failure modes.
5. Run dependency/SAST/secret scanning, DAST, infrastructure review and independent penetration testing; remediate findings.
6. Verify incident response, key-compromise playbook, disaster recovery, restore objectives and monitoring.
7. Complete legal/privacy, processor and residency review; obtain explicit release approval.

## Release boundary

This document is not implemented cryptography. Until approved design, supported provider capability, managed key custody, migration plan, tests and independent review exist:
- Do not claim PQ protection, end-to-end encryption or immunity to quantum attacks.
- Do not change ciphertext, keys, TLS or production secrets.
- Do not deploy, merge, enable real payments or run remote migrations.
- Keep production and financial execution NO-GO.

## Delivery sequence

P0: threat/data-flow inventory, webhook body-bound tests, provider-native webhook verification, secret/environment separation.
P1: isolated Preview primitive tests; reviewed PQ/hybrid HPKE envelope prototype without production data/keys; CPU, size and interoperability measurements.
P2: managed key custody, versioned envelope, rotation/recovery tests and per-hop hybrid TLS validation.
P3: encrypted backups, isolated restore proof, independent penetration test and incident response acceptance.
P4: staged rollout only after all gates, explicit approval, monitoring and rollback plan.
