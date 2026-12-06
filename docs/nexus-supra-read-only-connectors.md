# NEXUS SUPRA — read-only connector provisioning

This document describes the optional Preview-only evidence connectors. They do not grant NEXUS authority to modify repositories, Cloudflare resources, Stripe objects, customer records, or production systems.

## Runtime contract

- All outbound connector requests are fixed-host, fixed-path GET requests.
- Redirects are rejected and each request has a 5-second timeout.
- Responses are reduced to bounded operational metadata; raw API responses, user identities, secret values, and Stripe account identifiers are not returned to the model.
- Connector failures are reported as unavailable evidence. They never unlock write actions.
- Evidence is collected only through the authenticated NEXUS /evidence route, or when an operator explicitly enables include_evidence for a reasoning request.
- Do not paste credentials into the UI, prompts, issues, or chat.

## GitHub

Provision NEXUS_GITHUB_READ_TOKEN as a Cloudflare Worker secret only after deploying the dedicated Preview Worker.

Use a fine-grained GitHub token scoped only to:
- rzem92-png/prochelia-api
- rzem92-png/-prochelia

Grant read-only permissions needed for pull requests and Actions metadata/workflow runs. Do not grant Contents write, Pull requests write, Actions write, administration, secrets, or organization permissions.

## Cloudflare

Provision these as separate Worker secrets/variables:
- NEXUS_CLOUDFLARE_READ_TOKEN — API token limited to read-only Worker script metadata, D1 database metadata, and R2 bucket listing for the BELYBUZ account. The R2 list request must send `cf-r2-jurisdiction: eu`; the returned bucket list is scoped to EU jurisdiction, while object existence, backup integrity, and restore validity remain separate checks.
- NEXUS_CLOUDFLARE_ACCOUNT_ID — account identifier variable; this is not a credential.

Do not grant Workers Scripts write, D1 write, R2 object write/delete, account administration, billing, or user/zone management.

## Stripe

Provision NEXUS_STRIPE_TEST_READ_KEY only as a restricted test-mode key beginning rk_test_.

The adapter rejects keys that are not restricted test-mode keys. Grant only the minimum read permission required for GET /v1/account. Do not use a secret key (sk_), a live-mode key, or any permission for charges, refunds, transfers, payouts, customers, payment methods, webhooks, or account configuration.

## Before enabling connectors

1. Deploy only the dedicated NEXUS Preview Worker after review and approval of its PR dependency chain.
2. Create the secrets directly in Cloudflare's Worker secret manager; never send their values to ChatGPT or store them in Git.
3. Verify token scopes independently in each provider dashboard.
4. Call /evidence from an authenticated Preview session and inspect only the returned sanitized status.
5. Keep all write adapters absent until separate threat modelling, approval-ledger, immutable audit, kill-switch, tenant-isolation, and human-approval controls are accepted.

## Explicit non-capabilities

These adapters are evidence readers, not autonomous account operators. They do not merge pull requests, deploy Workers, run D1 migrations, edit R2, create Stripe payments, move funds, issue refunds, or enable Production. H24/7 execution additionally requires durable scheduling, queues/alarms, retries, alerting, dead-letter handling, observability, and an operator escalation policy.
