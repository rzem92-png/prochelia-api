# NEXUS SUPRA — Specialist agent team (phase 1)

**Status:** deterministic delegation registry plus bounded, independently invoked Preview model reports; advisory only, not a deployed autonomous background team.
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

The plan is advisory only. Specialist reports can now be generated through one separately budgeted Workers AI call per invocation. Calls are made sequentially by the authorized caller; no background queue, persistent agent memory or automatic eight-agent batch is enabled. The model has no tools, database access, external account access, write authority, payment authority, legal signature authority or production access.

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

L'endpoint Preview `POST /agents/nexus-supra/org-{tenant}/team/collaborate` prépare un tour et applique la réconciliation des rapports. `POST /agents/nexus-supra/org-{tenant}/team/collaborate/invoke` lance un seul appel de modèle pour le spécialiste explicitement désigné ; le demandeur collecte les rapports, puis appelle l'AUDITOR avec tous les rapports de spécialistes et soumet le lot complet à la réconciliation. Chaque appel partage le budget NEXUS par organisation : 3 appels par heure et 12 par jour, également partagé avec le raisonnement exécutif. Les sorties JSON non conformes, les rapports incomplets, les doublons et les contenus sensibles sont refusés. Les consignes spécialisées imposent notamment au rôle LEGAL de distinguer France, UE et Algérie et de ne pas présenter une règle comme actuelle sans source officielle et dates de publication/entrée en vigueur ; au CFO de distinguer calcul et prévision ; au CYBER de rester défensif ; au NEGOTIATOR de ne prendre aucun engagement ; et au CRISIS de distinguer scénario et prédiction. Cette étape active de vrais appels IA spécialisés en Preview, mais ne constitue pas encore une exécution autonome H24 : pas de file persistante, pas de mémoire inter-missions, pas d'appel groupé automatique, pas d'accès à des outils ou à des données client. Les rapports expirent après 30 minutes et sont supprimés après une réconciliation consultative complète. Aucun droit d'action n'est donné aux agents.
