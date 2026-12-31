# NEXUS SUPRA — runtime tenant-scoped (Preview candidate)

This change wires the NEXUS SUPRA runtime into the existing API Worker route chain. It derives the organization from the authenticated session user and an active organization_memberships row; no tenant identifier supplied by a browser is trusted. Only account role gerante with OWNER or MANAGER membership is admitted. Multiple active manager organizations fail closed with TENANT_SELECTION_REQUIRED until server-side active-organization selection is implemented.

Routes: GET /api/supra/domains, GET /api/supra/agents, POST /api/supra/plan, POST /api/supra/chat, POST /api/supra/collective, plus action-bound approval request/decide/detail/revoke routes.

Conversation memory is scoped by organization, authenticated user, conversation and agent. Audit writes carry the resolved organization id; a database trigger rejects missing or inactive organizations. Agent output is advisory and execution remains disabled.

Workers AI is bound as AI in Wrangler. SUPRA_AI_MODEL can override the default. This PR does not deploy the binding or apply the migration.

Safety: migration is additive and must be applied only by the confirmed Preview migration workflow. Production D1 and Workers are not modified or deployed. Espace Gérante UI remains a separate frontend change and is not claimed complete.
