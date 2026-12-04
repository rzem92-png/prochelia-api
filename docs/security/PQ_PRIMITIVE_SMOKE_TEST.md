# BELYBUZ — Isolated post-quantum primitive smoke test

## Purpose

The local-only smoke test exercises the Cloudflare Workers Web Crypto primitives available behind the opt-in `webcrypto_modern_algorithms` compatibility flag:

- ML-KEM-768: generate an ephemeral key pair, encapsulate a shared secret, decapsulate it, and compare the resulting secret bytes.
- ML-DSA-44: generate an ephemeral signing key pair, sign a fixed test message, verify the signature, then confirm that a modified message is rejected.

The fixture returns only pass/fail booleans and algorithm names. It never returns key material, shared secrets, ciphertext, or signatures.

## Isolation guarantees

- Uses a dedicated `wrangler.pq-smoke.jsonc` configuration and a separate test Worker entry point.
- Runs Wrangler with `dev --local`; it does not deploy or bind to the production application.
- Does not load D1, R2, KV, Durable Objects, secrets, production credentials, or customer data.
- The production `wrangler.jsonc` compatibility flags are not modified.
- CI has only `contents: read` permission and does not receive Cloudflare credentials.

## What this test proves — and does not prove

A passing run demonstrates that the isolated local Workers runtime can execute these primitive operations and that the tested round-trip/signature checks behave as expected in that runtime.

It does **not** implement or certify:
- HPKE or a complete hybrid key-establishment protocol;
- application-layer encryption, key derivation schedules, or envelope encryption;
- KMS/HSM custody, key rotation, revocation, backup, or disaster recovery;
- browser-to-edge, edge-to-origin, or third-party TLS negotiation;
- interoperability with other runtimes or cryptographic libraries;
- production performance, side-channel resistance, formal verification, or independent audit.

ML-KEM establishes shared key material; it is not bulk data encryption. ML-DSA provides signatures; it does not encrypt data. Do not construct a production protocol from this smoke-test fixture.

## Promotion gates

Before any application integration, require a reviewed protocol and maintained implementation, interoperability vectors across every participating runtime, key-custody and lifecycle design, tenant/object/schema context binding, performance and failure-mode tests, rollback procedures, independent cryptographic review, and explicit production approval.
