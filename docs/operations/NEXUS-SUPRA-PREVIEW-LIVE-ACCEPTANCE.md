# NEXUS SUPRA — Preview live acceptance runbook

## Purpose

This runbook separates automated test evidence from a real authenticated Preview acceptance. It is not a Production release authorization.

## Current Preview architecture

- Dedicated Worker: `belybuz-nexus-supra-preview`.
- Pages Preview service binding: `NEXUS_SUPRA`.
- General API service binding remains separate.
- Worker resources: Workers AI, Preview D1, and tenant-named `NexusSupraAgent` Durable Objects.
- The hourly Worker cron is not proof that every tenant is continuously processed.
- Durable Object timers are created when a tenant object starts; they do not replace a global tenant discovery/dispatch service.

## Operator acceptance — required

Run only with a real account that is an active OWNER of a Preview organization. Do not send passwords, session cookies, API tokens, personal data, or customer records to support.

1. Open the Preview portal: https://72e81318.prochelia.pages.dev
2. Sign in through the normal application login.
3. Select the intended Preview organization. Confirm the UI shows that organization as active.
4. Open NEXUS SUPRA and submit a harmless objective, for example: `Analyse les risques techniques de la page d'accueil Preview et propose trois contrôles non destructifs.`
5. Select a low-risk technical domain and submit once.
6. Confirm the response is a governed advisory result, identifies the model only if the Worker returns it, and explicitly reports `execution_enabled: false`.
7. Confirm a persisted task appears in the history. Reload the page and confirm the task remains visible.
8. Switch to another organization (if the account has one) and verify that the first organization's task history is not displayed.
9. Sign out and confirm the NEXUS workspace and prior result are cleared.

## Evidence to record

Record only:
- UTC date/time;
- Preview URL and selected organization label (do not include its internal ID);
- HTTP outcome/status and returned error code, if any;
- whether a model answer was returned;
- whether history persisted after reload;
- whether organization switching and logout cleared the view.

Never record session cookies, credentials, full customer data, or unredacted request headers.

## Pass criteria

- Authenticated OWNER request succeeds on Preview.
- Actual Workers AI inference returns a non-empty answer.
- Result remains advisory-only and states execution is disabled.
- Task persistence and tenant scoping behave as expected.
- Logout clears client-side sensitive state.
- No Production resource, payment, remote migration, or customer business record is changed.

A successful anonymous 401 smoke test proves only that anonymous access is rejected. Mocked Workers runtime tests prove application behavior under test fixtures; neither proves live authenticated model inference.

## Current known limitations / next gates

1. **Authenticated live inference:** pending real OWNER execution and observation. Do not mark this passed from CI mocks.
2. **Tenant-wide continuous dispatch:** not implemented as a verified global scheduler. The hourly Worker cron plus per-object schedules do not prove all tenants are discovered and processed 24/7.
3. **External evidence connectors:** connector statuses can remain NOT_CONNECTED; configure read-only credentials and validate scopes before enabling evidence collection.
4. **Alerting and operations:** define and test alert delivery, dead-letter handling, retry budgets, incident escalation, and a kill switch before claiming operational H24.
5. **Recovery:** test Durable Object state recovery and Preview D1 restore from a verified backup before any Production consideration.
6. **Security:** complete authenticated multi-tenant acceptance with separate OWNER accounts, revoked memberships, origin checks, and negative tests.

## Release boundary

This runbook does not authorize merging PRs, deploying Production, applying remote D1 migrations, changing Production bindings/secrets, enabling Stripe live mode, or executing financial/legal/business actions. Each remains separately gated by verified evidence and explicit approval.
