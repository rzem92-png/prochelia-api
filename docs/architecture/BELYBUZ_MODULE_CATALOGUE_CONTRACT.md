# BELYBUZ — Versioned module catalogue and workspace composition contract

Status: implementation contract proposal. No endpoint, table, migration, persistence layer or autonomous feature is implemented by this document.

## Product rule

A workspace is composed from a versioned catalogue of independently governed modules. A profile is a starting recommendation, not a permission grant. The catalogue describes what a module does; the authorization system independently decides whether a particular actor may use it in a particular tenant and state.

## Catalogue entry

Each published catalogue version must define:
- stable module key and immutable semantic version;
- display name, concise purpose, supported locales and accessibility notes;
- compatible workspace profiles and dependencies;
- declared capabilities and required permission identifiers;
- data classification and retention category;
- external providers or subprocessors, if any;
- availability by environment and jurisdiction;
- maturity state: experimental, preview, generally_available, deprecated or retired;
- migration/compatibility notes for configuration changes;
- owner, review date and rollback target.

A module must not request wildcard permissions. Unknown capability identifiers fail closed. A client may render catalogue metadata but cannot authorize a capability.

## Workspace composition

A workspace composition request contains:
- workspace identifier;
- catalogue version or explicit request to resolve the current approved version;
- requested module keys and versions;
- bounded module configuration;
- reason/context for requested elevated capabilities, if applicable.

The server derives tenant and actor from the authenticated session, verifies workspace membership, validates every module against the selected profile, checks dependency and conflict rules, and evaluates permissions. The server returns a normalized composition with explicit states: enabled, pending_approval, unavailable, incompatible or rejected.

No module may become enabled merely because it was selected in the browser. The UI must distinguish selected, requested, enabled and operational. Disabled integrations remain visibly disabled; no optimistic display may imply that a payment, translation, publishing, storage or AI capability is connected.

## Lifecycle and change control

1. Catalogue maintainers propose a new module/version with threat model and data-flow description.
2. Product owner defines user problem, success metric and explicit non-goals.
3. Security/privacy review validates capabilities, data classes, retention and tenant boundaries.
4. Compatibility checks run against supported profile and workspace versions.
5. Tests verify allowlisted configuration, permission denial, dependency conflicts and safe disable.
6. Human reviewer approves the exact version and environment.
7. Preview release is feature-flagged and opt-in.
8. Telemetry measures adoption, errors, latency and safety signals without collecting unnecessary content.
9. Rollback disables the module and preserves auditable records required for legal/accounting integrity.
10. Production promotion requires a separate approval and evidence package.

## Permission model

Permissions are scoped by tenant, workspace, resource and action. Example vocabulary:
- workspace.read
- workspace.update
- module.request
- module.configure
- event.draft
- event.submit_review
- offer.draft
- offer.submit_review
- commerce.checkout.create
- attendee.checkin
- rights.read
- rights.propose
- trust.case.read
- trust.case.respond
- analytics.aggregate.read

This vocabulary is illustrative. Before implementation it must be reconciled with the canonical authorization model and existing permission registry. Do not duplicate or shadow existing role/permission identifiers.

A role grants only the minimum permissions required. Collaborator roles must not inherit owner privileges. High-impact actions (publication, payout destination change, refund, settlement, rights transfer, legal-term change, permanent sanction) require a distinct permission and, where policy says so, human dual control.

## Configuration safety

- Validate configuration against a versioned schema on the server.
- Enforce strict byte, depth, array and string bounds.
- Reject unknown fields and unknown enum values.
- Never store credentials, tokens, payment details or raw secrets in module configuration.
- Resolve provider credentials from server-side secret stores only.
- Escape all user-controlled display values and never treat configuration as executable code.
- Record configuration version, actor, timestamp and reason in an audit event.
- Apply changes atomically; failed validation leaves the previous composition unchanged.
- Configuration migration must be deterministic, tested and reversible where data semantics allow.

## Deactivation and deletion

Disabling a module prevents new actions but does not silently erase records, orders, financial entries, rights evidence, moderation cases or legally required audit trails. Data deletion follows purpose-specific retention and erasure policy. Deactivation must revoke active sessions/credentials associated with the module where applicable and must not strand users without an export or transition path where legally required.

## Acceptance tests

- A user cannot enable a module in a workspace they cannot access.
- A module key not in the approved catalogue is rejected.
- A module version that is retired or unavailable in the environment cannot be enabled.
- Missing dependencies and incompatible modules are rejected without partial writes.
- Client-forged permissions and tenant identifiers are ignored/rejected.
- A collaborator cannot enable an owner-only capability.
- Unknown config keys, oversized values and malformed nested data are rejected.
- Disabling a module blocks new actions while preserving historical order/ledger/audit records.
- Feature flags default closed and Preview/Production availability is evaluated server-side.
- Every successful or denied change produces a minimally scoped audit event.

## Non-goals

This proposal does not authorize automatic module installation, autonomous spending, publication, PSP checkout, payouts, legal commitments, external AI execution or production release. The current local Adaptive Studio selector is only a design prototype; its selected modules are not persisted or operational.
