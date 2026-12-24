# BELYBUZ export catalogue v1 — reviewed boundaries

Status: design/qualification only. This document does not enable any export category. Runtime v1 remains limited to `PERSONAL / JSON / profile`.

## Global rules

1. The authenticated session determines the requester. Never accept requester, tenant, role, user, resource or ownership identifiers from the request body as authority.
2. Personal scope means the authenticated user only. Organization scope requires a fresh active `organization_memberships` check for the requested organization and role on every request and worker claim.
3. Organization records are eligible only when `tenant_id = authenticated_organization_id`. A NULL tenant is never interpreted as shared, global or belonging to the current organization.
4. For organization resources represented by `organization_resource_links`, require an active link and matching resource `tenant_id`; never infer ownership from a user ID, email, name or historical activity.
5. Never export another person's direct identifiers or private content merely because that person shares a mission, organization, payment or support case with the requester. Use explicit field-level redaction and record-level exclusion.
6. `DATA_SUBJECT` requests require a separately verified identity/authority workflow. A supplied subject user ID is not proof of authority.
7. Exclude password hashes, session/token hashes, API credentials, reset secrets, PSP tokens, encryption material, security secrets and private evidence by default.
8. The catalogue is versioned. Changing table membership, field projections, redaction or snapshot semantics requires a schema version bump and regression fixtures.

## Current v1 allowlist

| Scope | Table | Ownership proof | Projection | Status |
|---|---|---|---|---|
| PERSONAL | `users` | `users.id = authenticated_user_id` | `id, role, email, first_name, last_name, phone, status, created_at, updated_at` | IMPLEMENTED |
| PERSONAL | `sessions` | `user_id = authenticated_user_id` | none | EXCLUDED: authentication/session material |
| PERSONAL | `users.password_hash` | — | none | EXCLUDED: authentication secret |

The profile query is deliberately allowlisted in SQL. Do not replace it with `SELECT *`.

## Candidate personal-data sources — not yet enabled

| Table | Candidate ownership path | Risk / required review | Current decision |
|---|---|---|---|
| `clients` | `clients.user_id = subject_user_id` | `notes` may contain third-party or sensitive free text; tenant may be NULL | Exclude until field review; candidate fields are address/city/postal code and timestamps only |
| `intervenants` | `intervenants.user_id = subject_user_id` | professional description/service area may contain free text or third-party data | Exclude until field review |
| `organization_memberships` | `user_id = subject_user_id` | organization membership, role, status and invitation metadata | Candidate personal membership record only; never export other members' details |
| `organizations` | join through the subject's active membership | legal name and organization profile may be organization data, not solely the user's | Exclude from personal scope pending legal basis and projection review |
| `missions` | join through the subject's own client/intervenant record | counterpart identifiers, service address, scheduling, pricing and tenant NULLs | Exclude until third-party redaction and tenant proof exist |
| `evaluations` | `author_user_id = subject_user_id` | comments about another person; received evaluations are authored by third parties | Exclude until authored/received paths and comment redaction are specified |
| `disponibilites` | join through own `intervenant_id` | schedule and location inference; tenant NULLs | Exclude until field and tenant review |
| `paiements` | join through own mission participant | payment status/reference and counterpart data | Exclude; finance scope remains separately fail-closed |
| `documents` | `user_id = subject_user_id` | `file_reference` points to private evidence/document objects | Exclude by default; no object key or private evidence in archive |
| `conflits` | join through own mission participant | free text includes other party and potentially sensitive allegations | Exclude until field-level redaction and legal review |
| `journal` | `user_id = subject_user_id` | free-text details and entity references may disclose third parties/secrets | Exclude until sanitization and retention review |

## Organization-scope candidate sources — not yet enabled

Organization exports must not be built by adding a tenant filter to every table indiscriminately. Each table needs an approved ownership rule and field allowlist.

- `organizations`: require active organization row and active requester membership.
- `organization_memberships`: include only the requester's own membership metadata by default; member directory data is excluded.
- `organization_resource_links`: include only links for the authenticated organization with `status='active'`; use it as an ownership edge, not as permission by itself.
- `clients`, `intervenants`, `missions`: require both exact `tenant_id = organization_id` and an active resource link where the resource type applies. Remove counterpart PII and private free text unless explicitly approved.
- `payment_transactions`, `payout_requests`, `payment_disputes`, `payment_reconciliation`, `payment_audit`, wallets and ledgers: excluded until finance-specific tenant A/B, role, audit, reconciliation and legal review pass.
- `operational_cases`, `complaints`, `case_actions`, `quality_events`, `support_cases`, `support_case_events`, `commercial_tasks`, `recruitment_tasks`: excluded until requester visibility, third-party data, evidence and free-text redaction are reviewed table by table.
- `copilot_*`, `supra_audit_events`, `security_audit`, `security_rate_limits`, `identity_verifications`, `document_security_scans`, `notification_outbox`, `action_outbox`: excluded; operational/security internals are not a general customer export.

## Canonical schema inventory checked

The candidate mappings below were checked against Preview-canonical migrations `0000`, `0001`, `0023`, `0024`, `0025` and `0026`. These columns are an inventory, not an export allowlist.

| Table | Canonical columns observed | Tenant/ownership notes | Decision |
|---|---|---|---|
| `users` | `id, role, email, first_name, last_name, phone, password_hash, status, created_at, updated_at` | Personal owner is `id`; no tenant column in auth foundation | Only the explicit profile projection is enabled; never export `password_hash` |
| `sessions` | `id, user_id, token_hash, expires_at, created_at` | `user_id` is personal owner | Excluded entirely |
| `clients` | `id, user_id, address, city, postal_code, notes, created_at, updated_at` | `user_id`; nullable `tenant_id` added by 0024 | Candidate only; `notes` excluded until reviewed |
| `intervenants` | `id, user_id, professional_status, description, service_area, hourly_rate, validation_status, created_at, updated_at` | `user_id`; nullable `tenant_id` added by 0024 | Candidate only; free text excluded |
| `missions` | `id, client_id, intervenant_id, prestation_id, start_at, end_at, address, price_client, price_intervenant, commission, status, created_at, updated_at` | nullable `tenant_id` added by 0024; joins both counterpart records | Excluded until third-party redaction and ownership proof |
| `paiements` | `id, mission_id, amount, status, provider_reference, created_at` | nullable `tenant_id` added by 0024; mission-linked | Finance excluded |
| `disponibilites` | `id, intervenant_id, start_at, end_at, status` | nullable `tenant_id` added by 0024 | Candidate only; schedule/location risk |
| `evaluations` | `id, mission_id, author_user_id, target_user_id, rating, comment, created_at` | nullable `tenant_id` added by 0024; authored and received paths differ | Excluded pending third-party/comment policy |
| `documents` | `id, user_id, document_type, file_reference, status, expires_at, created_at` | nullable `tenant_id` added by 0024 | Excluded; never expose private object references by default |
| `conflits` | `id, mission_id, type, description, status, created_at` | nullable `tenant_id` added by 0024; mission-linked | Excluded; free text and counterpart data |
| `journal` | `id, user_id, action, entity_type, entity_id, details, created_at` | nullable `tenant_id` added by 0024 | Excluded until details are sanitized |
| `organizations` | `id, legal_name, display_name, country_code, status, created_by_user_id, created_at, updated_at` | Organization identity is not personal ownership | Organization scope only after active membership check |
| `organization_memberships` | `id, organization_id, user_id, role, status, invited_by_user_id, created_at, activated_at, revoked_at` | Active membership is the authorization edge; table has no tenant column | Personal export may eventually include only the subject's own membership metadata |
| `organization_resource_links` | `id, organization_id, resource_type, resource_id, status, linked_by_user_id, created_at, revoked_at` | Resource edge is active only when status is active and resource tenant matches | Required additional ownership proof for linked resources; not permission by itself |
| `payment_transactions` | `id, idempotency_key, mission_id, client_id, intervenant_id, type, status, gross_cents, commission_cents, provider_fee_cents, refund_cents, net_intervenant_cents, currency, provider, provider_payment_id, provider_payout_id, reason, metadata_json, created_at, updated_at` | nullable `tenant_id` added by 0025 | Excluded pending finance-specific review |
| `payout_requests` | `id, idempotency_key, wallet_id, user_id, amount_cents, currency, mode, status, provider, provider_payout_id, failure_code, failure_message, requested_at, completed_at, updated_at` | nullable `tenant_id` added by 0025 | Excluded |
| `payment_disputes` | `id, mission_id, transaction_id, client_id, intervenant_id, status, reason, amount_cents, resolution, resolved_at, created_at, updated_at` | nullable `tenant_id` added by 0025 | Excluded |
| `payment_reconciliation` | `id, provider, external_id, internal_transaction_id, internal_payout_id, amount_cents, currency, status, checked_at` | nullable `tenant_id` added by 0025 | Excluded; reconciliation internals |
| `payment_audit` | `id, event_type, transaction_id, payout_id, mission_id, user_id, result, metadata_json, created_at` | nullable `tenant_id` added by 0025 | Excluded; internal audit |

The personal export runtime does not query any of these candidate tables today. It continues to query only the nine explicitly allowlisted `users` columns.

## Tenant NULLs and backfill

The Preview-canonical migrations add nullable tenant columns to many legacy tables and create `tenant_backfill_reviews`. There is no automatic ownership backfill in this export work. Until a row has an approved mapping and the actual stored `tenant_id` is non-NULL and matches the organization, it is excluded from organization export. Never infer or repair ownership as part of an export request.

## Large exports and consistency contract

Before any non-profile category is enabled:

- Establish a database-consistent snapshot time and a deterministic, stable composite cursor for every source table.
- Bind every cursor to the job ID, requester, tenant, catalogue version, filters and snapshot; reject cursor tampering/replay across jobs.
- Persist progress only after a page is durably committed; make retries idempotent and bounded.
- Enforce per-category row/byte quotas, total archive size, runtime budget and cancellation checks.
- CSV cells must neutralize spreadsheet formulas; ZIP paths must be canonical, bounded and traversal-safe.
- Include a manifest with catalogue version, source counts, exclusions, generated time, integrity hashes and retention deadline.
- Verify R2 post-upload read-back and SHA-256 before READY; recheck encrypted and plaintext hashes before download.
- Test A/B account and organization isolation, IDOR, role downgrade, membership revocation during a job, tenant NULLs, duplicate Queue delivery, concurrent claims, cancellation races, object corruption, key rotation, expiry, purge and restore.

## Activation gate

No category beyond the current profile projection is enabled until its ownership SQL, selected columns, redactions, retention, audit event, adversarial fixtures and independent review are complete. Organization and DATA_SUBJECT scopes remain unsupported. Finance remains fail-closed at the legacy route and excluded from this catalogue.
