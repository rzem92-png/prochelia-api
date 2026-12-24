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
