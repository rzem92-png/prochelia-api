# BELYBUZ Technical Boundary & Repository Audit V1

## Audit evidence
Repository: `rzem92-png/prochelia-api` (historic repository identifier; current product brand directive is BELYBUZ).
Snapshot reviewed: default-branch commit `038ed5b869a49cbbc80f3ebde1ecb830a646073b`.

Read-only inspection:
- `src/index.js` is the consolidated Worker entry and approximately 239 KB at the reviewed snapshot.
- It imports and dispatches `handleV7Route` from `src/v7-routes.js` for `/api/v7/*`.
- `src/v7-routes.js` is an additive route module (~12.6 KB) with status, checks, mission, security, finance and strategy routes.
- No BELYBUZ Creator, Toolbox, ORBIT, Tool Request or LIVE API route strings were found in the entrypoint snapshot.
- `wrangler.jsonc` binds the historic API Worker and D1. No BELYBUZ-specific backend or creator-tool namespace was evidenced in this inspection.
- This is a source-search/read-only audit, not a complete route or deployment audit.

## Architecture decision for safe first implementation
**Default: isolate BELYBUZ code as an additive namespace and do not modify legacy Prochelia handlers.** Before route integration, confirm that this repository is the approved backend for BELYBUZ. A dedicated BELYBUZ repository would provide stronger product and deployment isolation but requires a repository-creation/ownership decision.

### Proposed module boundary (if this repository is approved)
```
src/
  belybuz/
    routes.js                 # route adapter, no business logic
    catalogue/
      schema.js
      service.js
      repository.js
    orbit/
      request-service.js
      discovery-service.js
      state-machine.js
    supra/
      policy.js               # capability and risk gates; no secrets
      build-request.js         # spec-only/sandbox orchestration
    live/
      safety.js
      session-contract.js
    common/
      authz.js
      validation.js
      audit.js
      limits.js
```

A single adapter would be mounted behind a dedicated, versioned prefix such as `/api/belybuz/v1/*`, with explicit authentication, role/ownership checks and route allowlisting. No wildcard agent route.

## Required separation
- Reuse shared authentication only after its contract and session identity are verified.
- Keep BELYBUZ business objects, schemas and migration IDs separate from legacy mission/service objects.
- No cross-product data reads without an explicit, reviewed contract and user consent where applicable.
- No automatic fallback from a BELYBUZ authorization failure to a legacy route.
- No production bindings or secrets in prototype modules.
- Use isolated tests and synthetic fixtures.

## Data ownership
Initial objects: creator tool catalogue, tool request, discovery results, user feedback, opportunity, collaboration project, mission/task, consent, agent run, build artifact, release review, audit event. Every object must have an explicit owner/tenant and policy. Public catalogue records may be read publicly only if their publication state is `available`; internal drafts, specs, prototypes and agent artifacts must be inaccessible to ordinary users.

## First implementation order
1. Confirm repo/product boundary and map current authentication/session/RBAC contract.
2. Add BELYBUZ module directory with no route wiring.
3. Define schema validators and unit tests.
4. Implement catalogue repository/service against a mocked or local test database.
5. Add request lifecycle state machine and authorization tests.
6. Integrate route adapter only after the boundary/security review.
7. Stage in an isolated environment; never remote-migrate or deploy Production without approval.

## Risk gates
- The legacy entrypoint is large and high-risk; avoid broad edits or copy/paste route changes.
- No code generation agent receives production credentials.
- No request can trigger a build, deploy or payment by itself.
- Any schema change needs migration-lineage reconciliation and a tested rollback/restore strategy.
- All new routes must have cross-user/cross-tenant adversarial tests and exact-HEAD CI evidence.

## Open architecture question
Should BELYBUZ use the historic `prochelia-api` backend or a dedicated repository/API? Until confirmed, treat this document and the branch as design artifacts only; no new production-facing route is introduced.
