# BELYBUZ — Dossier de readiness Preview / Release
Date: 2027-01-01
Candidate PR: #1284
Target branch: main
Environment: Cloudflare Preview EU only

## 1. Scope and safety boundary

This dossier records verified evidence and outstanding release blockers. It is not a production approval.

- Production Worker `prochelia-api` and Production D1 are out of scope.
- Preview D1: `prochelia-preview-eu-2026-11-17` (`e3cf167c-37e1-4d72-9ac6-b3e27c14b97f`).
- Production D1 deny-list: `04f52830-ef5a-4f17-a640-42bbc2381bba`.
- Synthetic data only for tests; no real payments.
- No merge, production deployment, or remote D1 migration is authorized by this PR.

## 2. Migration chain 0033–0037

Canonical chain is now represented in source through 0037:
- 0033 user language preference.
- 0034 organization invitation onboarding.
- 0035 invitation acceptance hardening.
- 0036 NEXUS SUPRA conversations.
- 0037 Gérante email verification.

Read-only Cloudflare D1 inspection on 2027-01-01 found the remote ledger recorded through 0036; 0037 was absent. The 0037 table and index were also absent at inspection time. The migration workflow accepts the exact remote baseline through 0036 and requires a fresh encrypted R2 EU backup, Object Lock verification, checksum and round-trip before applying 0037.

## 3. Preview Worker and storage

Cloudflare architecture inspection confirmed the distinct `prochelia-api-preview` Worker is deployed on workers.dev and binds to the Preview D1. Its existing Preview bindings include Workers AI and the dedicated EU R2 buckets for backup and Home Services evidence. The checked-in Preview Wrangler config now preserves these bindings and keeps Home Services explicitly disabled until its evidence pipeline passes.

The migration workflow and Preview Worker configuration use the established EU backup bucket `prochelia-preview-backups-eu-locked`. The separate backup PR was aligned to the same bucket.

## 4. Authentification Gérante and invitations

The candidate integrates the OTP email flow with Brevo:
- email-code request and verification;
- one-time code hashing, expiry and attempt limits;
- password reset;
- atomic D1 batch boundaries for bootstrap and OTP consumption;
- session revocation after password reset.

CI validates the code and regression tests. Remote migration 0037, Brevo delivery, browser UI wiring, and complete Worker/D1 end-to-end journeys remain NOT VERIFIED. Invitation migrations 0034–0035 are present in the canonical chain and covered by SQL tests; live invitation journeys remain NOT VERIFIED.

## 5. Clients, intervenants and Home Services

Worker build, migration SQL, V7 security, and NEXUS runtime CI pass on the reviewed candidate commit. Home Services database constraints and local synthetic tenant-isolation tests are covered.

The live provider-evidence pipeline is still intentionally fail-closed (`PROVIDER_EVIDENCE_PIPELINE_NOT_READY`). Do not enable provider discovery or assignments until private upload, malware scanning, provenance, consent and reviewer attestation are validated end-to-end in Preview.

## 6. PSP Sandbox

Payment movement remains disabled. `paymentsConfigured()` is intentionally fail-closed and manual settlement is rejected. No PSP adapter, verified webhook integration, sandbox charge/refund/transfer journey, or payout reconciliation is proven yet.

Recommended Stripe architecture for BELYBUZ marketplace: Connect, separate charges and transfers, hold transfer until service completion, platform-owned pricing/liability, Express connected accounts and embedded onboarding. This is an architecture recommendation, not an activated integration. Platform risk and negative-balance exposure must be explicitly accepted and legally reviewed before any launch.

## 7. NEXUS SUPRA

The 16-agent registry is included with specialist identities and a dedicated guard workflow. Agents remain advisory-only with no write tools. Sensitive actions require human approvals. The registry and conversation runtime CI pass. Individual/collective agent tool execution, UI wiring, production-grade permissions and audit trails remain NOT VERIFIED; no autonomous write execution is enabled.

## 8. Security, privacy and compliance

- V7 authorization regression CI: PASS.
- Migration SQL CI: PASS.
- Worker build CI: PASS.
- NEXUS conversation runtime CI: PASS.
- NEXUS 16-agent registry guard CI: PASS.

Outstanding evidence:
- backup and restore E2E;
- full tenant-isolation E2E across customer, provider, manager and Home Services routes;
- PSP sandbox E2E;
- security and legal/RGPD review, including processor agreements, retention, rights handling, incident response and data-flow register;
- load and recovery exercise;
- human release approval.

## 9. Release decision

**Current status: NO-GO for Production.**

Preview code and CI can continue to be validated. Production gate remains closed until all outstanding evidence is independently recorded and the authorized human release approver explicitly approves the release.

## 10. Evidence references

- Candidate PR: https://github.com/rzem92-png/prochelia-api/pull/1284
- Preview Worker: https://prochelia-api-preview.rzem92.workers.dev
- Read-only D1 ledger inspection: 0000–0036 recorded at inspection time.
- CI candidate commit before this dossier was added: `beaacef6886d05ab035c48e329ccefd9e4bf2537` (all five configured checks passed).


## 11. Follow-up inspection — execution gates and PSP code (2027-01-01)

### Preview backup/migration workflow dispatch limitation

- The workflow `.github/workflows/apply-preview-d1-migrations.yml` requires `workflow_dispatch` input `confirm_preview=APPLY_PREVIEW_ONLY` and also gates the job on `github.ref == refs/heads/main`.
- Therefore it cannot be run from the open feature branch while PR #1284 remains unmerged. The current repository does not yet provide an independently dispatchable backup-only workflow from this candidate branch.
- Do not merge this PR merely to unlock the workflow. Before applying 0037, create/review a separate, narrowly scoped Preview backup-and-restore workflow that can be manually dispatched against the exact Preview account/database IDs, exports no other database, verifies EU R2 Object Lock/checksum/decryption/SQLite integrity, and produces evidence without schema writes. Keep migration application as a second separately approved action.

### Stripe adapter code inspection

- The current webhook verifier expects the custom `x-prochelia-signature` / `x-webhook-signature` HMAC format and `PAYMENT_WEBHOOK_SECRET`; it is not Stripe's native `Stripe-Signature` timestamped signing scheme.
- The current webhook handler rejects financial settlement event types with `ATOMIC_SETTLEMENT_LEDGER_REQUIRED`, and the current payment onboarding only creates a local pending account/wallet. It does not create or onboard a Stripe connected account.
- The current mission payment path creates a local pending transaction only. It does not create a Stripe PaymentIntent. `paymentsConfigured()` remains deliberately false.
- The existing webhook's legacy wallet mutation path must not be enabled for Stripe separate charges and transfers. A dedicated adapter and atomic ledger transition must be implemented with Stripe event verification, event de-duplication, tenant/mission/beneﬁciary checks, transfer idempotency, and refund/dispute reversals.
- Stripe documentation search confirms separate charges and transfers debit the platform balance for Stripe fees, refunds and disputes; refunds do not automatically reverse separate transfers. The adapter must explicitly reconcile and reverse transfers when appropriate. No funds movement was performed during this inspection.

### Updated release decision

**NO-GO remains in force.** The next safe engineering increment is a dedicated Preview-only backup/restore workflow and its evidence tests. No merge, migration, deployment or money movement is authorized by this update.
