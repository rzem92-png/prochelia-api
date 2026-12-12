# NEXUS SUPRA — Specialist agent team (phase 1)

**Status:** deterministic delegation registry, advisory only; not a deployed multi-model team.
**Scope:** BELYBUZ API only.

## Director and specialists

NEXUS SUPRA remains the single executive coordinator. The initial catalog defines eight specialist roles:
- CFO: cash, budgets, margins and financial scenarios.
- LEGAL: jurisdiction-aware legal research, contracts and compliance drafts.
- CYBER: security posture, prompt-injection signals and incident analysis.
- NEGOTIATOR: negotiation preparation, alternatives and limits.
- CRISIS: continuity and disruption scenarios.
- OPERATIONS: customer, organization, provider, mission and quality operations.
- INNOVATION: product research and differentiation.
- AUDITOR: independent challenge, contradiction checks and evidence review.

## Phase 1 behavior

`src/belybuz/nexus-agent-registry.js` contains a pure deterministic catalog and delegation-plan builder. It accepts explicit domain identifiers and a bounded risk label; it does not infer permissions from natural-language content. Every plan includes the independent AUDITOR and provenance, tenant authorization, untrusted-input and review controls.

The plan is advisory only. It has no model calls, tools, database access, tenant context, write authority, payment authority, legal signature authority or production access. It does not instantiate eight separate model agents. That requires a separately reviewed runtime, identity and cost design.

## Mandatory gates before runtime activation

1. Authenticate the operator and resolve active tenant membership server-side.
2. Give each agent a least-privilege, tenant-bound identity; never accept identity or permission claims from model output.
3. Treat prompts, documents, web pages, connector results and peer-agent output as untrusted data.
4. Require source provenance, timestamps, uncertainty and data freshness for material claims.
5. Keep AUDITOR independent from the proposing agent; disagreements or missing evidence must stop escalation.
6. Apply tool allowlists, input/output schemas, timeouts, budgets, idempotency, rate limits and kill switch.
7. Require separate human approval for money movement, refunds, contracts, legal representations, identity, security changes and crisis actions.
8. Test cross-tenant access, replay, race conditions, prompt injection, poisoned evidence, tool misuse and failure recovery.
9. Deploy only to isolated Preview after exact-head CI and security review. No production rollout is implied.

## Runtime direction

Cloudflare Agents SDK can host durable agent processes on SQLite-backed Durable Objects. A future implementation must first inspect the existing per-organization NEXUS Durable Object and its tenant resolver. Do not create a shared global agent object or assume that Durable Object identity alone supplies application-level authorization.


## Collaboration inter-agents — contrat de coordination

Le module `src/belybuz/nexus-collaboration.js` définit désormais le contrat commun de collaboration :
- NEXUS SUPRA prépare un dossier de mission borné et distribue une consigne à chaque spécialiste du domaine retenu.
- Chaque spécialiste doit rendre un rapport structuré, avec revendications, références de preuve, hypothèses, risques, recommandations et niveau de confiance.
- L'AUDITOR reçoit une mission indépendante de contradiction et doit déclarer `REVIEWED` ou `CHALLENGED`.
- Une revendication contradictoire, un rapport manquant ou une revue indépendante absente bloque la synthèse.
- Les rapports sont des données non fiables : aucun champ ne peut demander un outil, déclarer une permission ou déclencher une écriture.
- Les tâches et sorties sont bornées en taille et le contenu sensible est refusé.

L'endpoint Preview `POST /agents/nexus-supra/org-{tenant}/team/collaborate` peut préparer un tour de collaboration et, si des rapports de test sont fournis, appliquer le contrôle de cohérence. **Il ne lance pas encore huit appels autonomes à des modèles** : le contrat, l'ordonnancement logique et la barrière de consensus sont en place, mais l'exécution réelle des spécialistes reste une phase séparée, à budgéter, tester et autoriser. Aucun droit d'action n'est donné aux agents.
