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



## 12. Follow-up engineering — backup isolation and payment guardrails (2027-01-01)

### Backup-only workflow

- Added `.github/workflows/backup-preview-d1.yml` as a separate manually gated workflow. It is restricted to `refs/heads/main` and requires the exact input `BACKUP_PREVIEW_ONLY`.
- The workflow pins the exact Preview account, D1 database name/UUID and EU jurisdiction; denies the known Production D1 UUID; checks the R2 EU bucket and 90-day Object Lock; exports only the Preview D1; encrypts the SQL with AES-256; verifies the decrypted checksum; uploads the encrypted export and manifest to private R2; downloads both and verifies byte-for-byte equality plus decrypted checksum.
- The backup-only workflow contains no D1 migration-apply or D1 execute command. A structural regression test was added to `tests/preview-migration-workflow.test.mjs`.
- The workflow is not dispatchable from the feature branch until its definition exists on `main`. It has not been run; no real backup or restore evidence is claimed.

### Stripe Sandbox adapter guardrails

- Fixed refund input validation: an explicitly supplied invalid amount now fails closed instead of silently omitting the amount and turning the request into a full refund.
- Mission PaymentIntent creation now requires a transfer group and a three-letter lowercase currency; transfer creation requires mission and transfer-group references.
- Added `tests/stripe-connect-adapter.test.mjs` and wired syntax/unit checks into CircleCI.
- Important architecture gap remains: the current adapter still creates connected accounts through legacy `POST /v1/accounts` with `type=express` and uses `/v1/account_links`. This does not implement the Accounts v2 approach selected for this new marketplace integration. Stripe's current guidance recommends `POST /v2/core/accounts` for new Connect integrations and v2 Account Links / embedded onboarding. Do not treat the adapter as production-ready or enable `paymentsConfigured()` until this gap, v2 capability checks, native Stripe webhook verification, atomic ledger transitions, refunds/reversals and sandbox E2E are complete.
- No Stripe API call or money movement was performed by these changes.

### Current commit and CI evidence

- Latest candidate commit: `3353b971ec3587496ffd12d385fffb38fdf7b18b`.
- The previous commit `ac5ef885f018115b2c9989cea9520fd275c9d3a5` reported a successful CircleCI status for `worker-preview-validation`.
- The latest payment/CI commits have no new CircleCI status recorded at the time of this update; the new adapter unit test is therefore added but not yet claimed as passing.
- PR #1284 remains open in Draft and unmerged. Production remains NO-GO.


### Accounts v2 France-specific onboarding blocker

- Official Stripe API reference for `POST /v2/core/accounts` confirms that France is among the countries where an `account_token` is required. The v2 onboarding flow must therefore include secure creation/use of the required Account Token before creating a connected account; simply replacing `/v1/accounts` with `/v2/core/accounts` would be incomplete.
- For the selected Express marketplace setup where BELYBUZ is responsible for negative balances, the v2 configuration must explicitly align `dashboard: express`, `defaults.responsibilities.fees_collector: application`, `defaults.responsibilities.losses_collector: application`, and the recipient `stripe_transfers` capability. Stripe's API reference rejects incompatible Express/responsibility combinations.
- The adapter is deliberately not marked ready. The current v1 account creation path has been replaced in the candidate with Accounts v2 recipient creation, a French Account Token requirement, a v2 recipient capability read, and a v2 hosted onboarding Account Link. Client-side token generation, Connected Account Agreement display/acceptance, and a live Sandbox end-to-end onboarding test remain outstanding. No connected account has been created by these code changes.


## 13. Stripe Accounts v2 recipient creation — French token handling (2027-01-01)

- Stripe's current Accounts v2 API reference lists `account_token_required` for mandated countries including France. The Connect account-token guide clarifies that French platforms must use Account Tokens for identity/contact/display-name fields when an Account has the `merchant` configuration or the request adds it; `identity.country` can be set directly. BELYBUZ's selected marketplace account is recipient-only (no merchant/card_payments configuration), so this country-specific requirement must be confirmed against the exact platform/account configuration before any live enablement.
- The adapter now requires an Account Token from the client-side Stripe.js collection flow and sends it to `POST /v2/core/accounts`, while setting only `identity.country=FR` directly and avoiding direct identity/contact/display-name fields alongside the token. The token must originate from Stripe.js and encode the required legal entity and Connected Account Agreement acceptance; BELYBUZ must not collect or relay raw KYC identity documents through its API.
- Account Token generation and UI capture are not implemented yet. The server-side adapter test uses a synthetic token only and mocks Stripe HTTP; no Stripe API request was sent.
- `createConnectedAccountLink` is intentionally fail-closed with `STRIPE_V2_ACCOUNT_LINK_NOT_IMPLEMENTED`. The v2 onboarding link / embedded onboarding path must be implemented and reviewed before any connected-account onboarding is enabled.
- Stripe source references: Accounts v2 create API (`account_token_required`, `param_alongside_account_token`); Connect account tokens guide (France-specific handling, Stripe.js tokenization and Connected Account Agreement acceptance).


## 14. Accounts v2 onboarding implementation increment (2027-01-01)

- Replaced new connected-account creation with `POST /v2/core/accounts`, using the official documented Stripe API version `2026-12-16.endive`.
- Recipient-only configuration requests `stripe_balance.stripe_transfers`, uses the Express dashboard and platform-owned fees/losses (`application/application`), and requests the recipient configuration in the response.
- Server creation requires a client-generated Account Token. The server sends `account_token` and `identity.country=FR`, but does not send raw KYC identity/contact/display-name fields alongside the token. The frontend must generate the token directly with Stripe.js and capture the Connected Account Agreement acceptance as Stripe requires.
- Added v2 hosted onboarding link creation through `POST /v2/core/account_links` and a v2 account retrieval to read the recipient transfer capability. A transfer-capability check returns active only when Stripe reports status exactly `active`.
- Added mocked unit tests for the v2 account create request, v2 Account Link request and capability status check. These tests are wired into CircleCI but have not yet been observed passing on the latest head.
- Stripe's official API reference shows the `account_token_required` error for mandated countries including France, and the Connect account-token guide documents Stripe.js tokenization and the no-PII-through-platform-server principle.
- No Stripe API request was executed and no account, payment or transfer was created. Sandbox E2E and the client-side token flow remain outstanding.


## 15. Latest CI status — Accounts v2 onboarding candidate (2027-01-01)

- CircleCI status for commit `6de7c80fbd16b34a968e801f12c40ca173d4eada` is `FAILURE` for `worker-preview-validation`.
- The CircleCI job URL is `https://app.circleci.com/workflow/6a5abded-c076-4f4f-aff3-36fd12a91f75/job/c71662c4-c536-42f9-96fc-d2a84fb388c6`.
- Job logs are not exposed by the currently connected GitHub/Cloudflare/Stripe tools, and the CircleCI dashboard URL is not accessible to the current web session. The failure cause is therefore NOT DIAGNOSED; no guess is recorded as fact.
- Do not merge or deploy this candidate. Inspect the failed CircleCI step and its logs before changing code or claiming the new tests pass.


## 16. Onboarding collection policy (2027-01-01)

- The v2 hosted Account Link now explicitly requests incremental collection of `currently_due` requirements, matching Stripe's Accounts v2 marketplace onboarding guide. The user can return later for further requirements; return from the hosted flow is not treated as proof of activation.
- Added a unit assertion for the `collection_options.fields=currently_due` payload.
- Latest candidate commit after this change: `dd680d5f3c51cb37b000ca568d997e76bc3d7c3f`. No CI status is yet recorded for this exact commit.


## 17. Latest CircleCI gate and Stripe onboarding semantics (2027-01-01)

- CircleCI `worker-preview-validation` on commit `ce438c71292ebd392e2178b541c7063ed48c0f66` reports `FAILURE`: https://app.circleci.com/workflow/cc5d7835-30f0-403c-81aa-bb7b8be9ca8f/job/86c50c10-3ed0-4ede-aa9b-f1e4593fdf1b
- The job log endpoint is not available through the current GitHub connector, and the CircleCI UI URL cannot be opened in the current session. Failure cause remains undiagnosed. Do not claim the Accounts v2 tests passed; do not merge or deploy.
- Stripe's Accounts v2 marketplace onboarding guide confirms the v2 Account Link body with `use_case.type=account_onboarding`, `refresh_url`, `return_url`, and `collection_options.fields=currently_due` for incremental collection.
- A redirect to `return_url` only indicates that the user exited the hosted flow; it does not prove that onboarding or recipient capability activation is complete. Re-fetch the account and verify `configuration.recipient.capabilities.stripe_balance.stripe_transfers.status === active` before any transfer.
- Current implementation includes the v2 Account Link and capability read, but account status synchronization via `v2.core.account[requirements].updated` webhook events and the UI to resume onboarding remain outstanding.


## 18. Enforced recipient capability gate for transfers (2027-01-01)

- `createMissionTransfer` now retrieves the connected Account through Accounts v2 before issuing a transfer and rejects unless `configuration.recipient.capabilities.stripe_balance.stripe_transfers.status` is exactly `active`.
- Added a mocked unit test proving a `pending` capability causes a fail-closed rejection and no `/v1/transfers` call.
- This check is a code-level guard only; no Stripe API calls were made against the connected account and no transfers were created. CI on the latest candidate remains unverified.


## 19. CI result after recipient transfer gate (2027-01-01)

- CircleCI `worker-preview-validation` for commit `294bd77211bc421e0865a83ecdc392bfaf9a77e4` reports `FAILURE`: https://app.circleci.com/workflow/0f973f9a-89bd-487f-8877-689121591f25/job/37480ae6-fddf-4c62-ba83-909d64ad1d10
- The connected GitHub integration exposes GitHub Actions logs, not CircleCI logs; the CircleCI UI remains inaccessible in this session. Root cause is still undiagnosed. Do not retry speculative code changes or report green CI.
- The latest source/test edits are committed, but their correctness is not certified by CircleCI. Keep PR #1284 Draft and production NO-GO until the failing step/log is inspected and a successful run is observed.


## 20. Webhook fail-closed regression coverage (2027-01-01)

- Extended `tests/payments-configured-guard.test.js` to assert that all currently recognized financial settlement webhook event types remain blocked behind the atomic-ledger gate, while unrelated/unknown event types are not classified as financial settlement.
- Added this test file to the CircleCI targeted payment validation command alongside `tests/stripe-connect-adapter.test.mjs`.
- This is regression coverage for the current safe refusal behavior, not an implementation of financial settlement. Payment events remain rejected until atomic D1 batch transitions and ledger idempotency are implemented and reviewed.
